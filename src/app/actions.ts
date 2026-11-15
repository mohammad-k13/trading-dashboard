"use server";

import { and, eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { activities, fills, journal, MISTAKES, orders, settings, trades } from "@/lib/db/schema";
import { isMarketOpen, holdingSessions } from "@/lib/market";
import { MODE_COOKIE, type ModeFilter } from "@/lib/mode";
import { feeRial, pctToPpm, rialToToman, roundTrip } from "@/lib/money";
import { hashPassword, randomToken, sha256, verifyPassword } from "@/lib/password";
import { feesOf, getAccountValue, getOrderDetail, getSettings, openQtyFor, todayRealized } from "@/lib/queries";
import { evaluateOrder } from "@/lib/risk";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession } from "@/lib/session";
import { fmtPrice } from "@/lib/format";
import { DEMO_MESSAGE, isDemo } from "@/lib/demo";

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

function refresh() {
  revalidatePath("/", "layout");
}

// ---------- auth ----------

export async function loginAction(_: unknown, form: FormData): Promise<{ error?: string }> {
  if (isDemo()) redirect("/");
  const password = String(form.get("password") ?? "");
  const next = String(form.get("next") ?? "/");
  const s = await getSettings().catch(() => null);
  const stored = s?.passwordHash ?? process.env.ADMIN_PASSWORD_HASH;
  if (!stored) return { error: "رمز عبور تنظیم نشده است (ADMIN_PASSWORD_HASH)." };
  if (!verifyPassword(password, stored)) {
    await new Promise((r) => setTimeout(r, 600));
    return { error: "رمز عبور اشتباه است." };
  }
  (await cookies()).set(SESSION_COOKIE, await signSession(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logoutAction() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

export async function setModeAction(mode: ModeFilter) {
  if (!["paper", "live", "all"].includes(mode)) return;
  (await cookies()).set(MODE_COOKIE, mode, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  refresh();
}

// ---------- orders ----------

const orderSchema = z.object({
  mode: z.enum(["paper", "live"]),
  symbol: z.string().trim().min(1, "نماد را وارد کن").max(30),
  companyName: z.string().trim().max(120).optional().nullable(),
  side: z.enum(["buy", "sell"]),
  qty: z.number().int().positive(),
  priceRial: z.number().int().positive(),
  stopRial: z.number().int().positive().nullable().optional(),
  targetRial: z.number().int().positive().nullable().optional(),
  source: z.enum(["scanner", "signal", "news", "manual"]),
  setupTags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  note: z.string().trim().max(2000).optional().nullable(),
  status: z.enum(["draft", "approved", "sent"]).default("approved"),
});
export type OrderInput = z.input<typeof orderSchema>;

export async function evaluateOrderAction(input: OrderInput) {
  const o = orderSchema.parse(input);
  const s = await getSettings();
  const fees = feesOf(s);
  const [account, today, openQty] = await Promise.all([
    getAccountValue(o.mode, s),
    todayRealized(o.mode),
    openQtyFor(o.mode, o.symbol, fees),
  ]);
  return evaluateOrder(o, {
    fees,
    maxLossPerTradeToman: s.maxLossPerTradeToman,
    maxDailyLossToman: s.maxDailyLossToman,
    maxPositionPct: s.maxPositionPct,
    accountValueToman: account.value,
    todayPnlToman: today,
    openQty,
    marketOpen: isMarketOpen(),
  });
}

export async function createOrderAction(input: OrderInput): Promise<ActionResult<{ id: number; verdict: "PASS" | "BLOCK" }>> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "ورودی نامعتبر" };
  const o = parsed.data;
  const risk = await evaluateOrderAction(o);
  const [row] = await db
    .insert(orders)
    .values({
      mode: o.mode,
      symbol: o.symbol,
      companyName: o.companyName || null,
      side: o.side,
      qty: o.qty,
      priceRial: o.priceRial,
      stopRial: o.stopRial ?? null,
      targetRial: o.targetRial ?? null,
      status: risk.verdict === "BLOCK" ? "blocked" : o.status,
      source: o.source,
      setupTags: o.setupTags,
      riskVerdict: risk.verdict,
      riskReasons: risk.reasons,
      plannedRiskToman: risk.plannedRiskToman,
      plannedRewardToman: risk.plannedRewardToman,
      rrPlanned: risk.rr,
      note: o.note || null,
    })
    .returning({ id: orders.id });
  await db.insert(activities).values([
    { mode: o.mode, type: "risk_check", symbol: o.symbol, title: `کنترل ریسک ${o.symbol}: ${risk.verdict === "PASS" ? "تأیید شد" : "مسدود شد"}`, payload: { orderId: row!.id, verdict: risk.verdict, reasons: risk.reasons } },
    { mode: o.mode, type: "order_created", symbol: o.symbol, title: `سفارش ${o.side === "buy" ? "خرید" : "فروش"} ${o.qty.toLocaleString("fa-IR")} سهم ${o.symbol} به قیمت ${fmtPrice(o.priceRial)}`, payload: { orderId: row!.id } },
  ]);
  refresh();
  return { ok: true, data: { id: row!.id, verdict: risk.verdict } };
}

const fillSchema = z.object({
  orderId: z.number().int(),
  qty: z.number().int().positive(),
  priceRial: z.number().int().positive(),
  filledAt: z.coerce.date().optional(),
});

export async function fillOrderAction(input: z.input<typeof fillSchema>): Promise<ActionResult> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  const parsed = fillSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "ورودی نامعتبر" };
  const f = parsed.data;
  const detail = await getOrderDetail(f.orderId);
  if (!detail) return { ok: false, error: "سفارش پیدا نشد" };
  const { order } = detail;
  if (["cancelled", "expired", "filled"].includes(order.status)) return { ok: false, error: "این سفارش قابل اجرا نیست" };
  const remaining = order.qty - detail.filledQty;
  if (f.qty > remaining) return { ok: false, error: `حداکثر ${remaining.toLocaleString("fa-IR")} سهم باقی مانده است` };
  const s = await getSettings();
  const ppm = order.side === "buy" ? s.buyFeePpm : s.sellFeePpm;
  await db.insert(fills).values({ orderId: order.id, qty: f.qty, priceRial: f.priceRial, filledAt: f.filledAt ?? new Date(), feeToman: rialToToman(feeRial(f.qty * f.priceRial, ppm)) });
  await db.update(orders).set({ status: f.qty === remaining ? "filled" : "partially_filled" }).where(eq(orders.id, order.id));
  await db.insert(activities).values({ mode: order.mode, type: "fill", symbol: order.symbol, title: `${order.side === "buy" ? "خرید" : "فروش"} ${f.qty.toLocaleString("fa-IR")} سهم ${order.symbol} اجرا شد`, payload: { orderId: order.id, priceRial: f.priceRial } });
  refresh();
  return { ok: true, message: "اجرا ثبت شد" };
}

const closeSchema = z.object({
  orderId: z.number().int(),
  qty: z.number().int().positive(),
  exitPriceRial: z.number().int().positive(),
  exitReason: z.enum(["stop", "target", "manual", "time", "other"]),
  followedPlan: z.boolean(),
  closedAt: z.coerce.date().optional(),
});

/** Closes (part of) an open long from a filled buy order: sell order + fill + trade + activity. */
export async function closeTradeAction(input: z.input<typeof closeSchema>): Promise<ActionResult<{ tradeId: number }>> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  const parsed = closeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "ورودی نامعتبر" };
  const c = parsed.data;
  const detail = await getOrderDetail(c.orderId);
  if (!detail || detail.order.side !== "buy") return { ok: false, error: "سفارش خرید پیدا نشد" };
  if (c.qty > detail.openQty) return { ok: false, error: `موجودی باز ${detail.openQty.toLocaleString("fa-IR")} سهم است` };
  const { order } = detail;
  const s = await getSettings();
  const fees = feesOf(s);
  const entry = Math.round(detail.fills.reduce((a, f) => a + f.qty * f.priceRial, 0) / detail.filledQty);
  const openedAt = detail.fills[0]?.filledAt ?? order.createdAt;
  const closedAt = c.closedAt ?? new Date();
  const rt = roundTrip({ qty: c.qty, entryRial: entry, exitRial: c.exitPriceRial, stopRial: order.stopRial }, fees);

  const tradeId = await db.transaction(async (tx) => {
    const [sell] = await tx.insert(orders).values({
      mode: order.mode, symbol: order.symbol, companyName: order.companyName, side: "sell", qty: c.qty, priceRial: c.exitPriceRial,
      status: "filled", source: order.source, setupTags: order.setupTags, riskVerdict: "PASS", riskReasons: [], note: `بستن معامله‌ی سفارش #${order.id}`,
    }).returning({ id: orders.id });
    await tx.insert(fills).values({ orderId: sell!.id, qty: c.qty, priceRial: c.exitPriceRial, filledAt: closedAt, feeToman: rialToToman(feeRial(c.qty * c.exitPriceRial, fees.sellFeePpm)) });
    const [t] = await tx.insert(trades).values({
      mode: order.mode, symbol: order.symbol, openedAt, closedAt, qty: c.qty, entryAvgRial: entry, exitAvgRial: c.exitPriceRial,
      feesToman: rialToToman(rt.feesRial), pnlToman: rialToToman(rt.pnlRial), pnlPct: rt.pnlPct, rMultiple: rt.rMultiple, exitReason: c.exitReason,
      plannedStopRial: order.stopRial, plannedTargetRial: order.targetRial, followedPlan: c.followedPlan, holdingSessions: holdingSessions(openedAt, closedAt),
      setupTags: order.setupTags, source: order.source, entryOrderId: order.id,
    }).returning({ id: trades.id });
    await tx.insert(activities).values({ mode: order.mode, type: "exit", symbol: order.symbol, title: `خروج از ${order.symbol}: ${rialToToman(rt.pnlRial) >= 0 ? "سود" : "ضرر"} ${Math.abs(rialToToman(rt.pnlRial)).toLocaleString("fa-IR")} تومان`, payload: { tradeId: t!.id, orderId: order.id, pnlToman: rialToToman(rt.pnlRial), r: rt.rMultiple } });
    return t!.id;
  });
  refresh();
  return { ok: true, data: { tradeId }, message: "معامله بسته شد" };
}

export async function cancelOrderAction(orderId: number): Promise<ActionResult> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  const [o] = await db.update(orders).set({ status: "cancelled" }).where(and(eq(orders.id, orderId), sql`${orders.status} in ('draft','blocked','approved','sent')`)).returning();
  if (!o) return { ok: false, error: "فقط سفارش‌های اجرانشده قابل لغو هستند" };
  await db.insert(activities).values({ mode: o.mode, type: "note", symbol: o.symbol, title: `سفارش ${o.symbol} لغو شد`, payload: { orderId } });
  refresh();
  return { ok: true, message: "سفارش لغو شد" };
}

export async function markSentAction(orderId: number): Promise<ActionResult> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  const [o] = await db.update(orders).set({ status: "sent" }).where(and(eq(orders.id, orderId), sql`${orders.status} in ('draft','approved')`)).returning();
  if (!o) return { ok: false, error: "این سفارش قابل ارسال نیست" };
  await db.insert(activities).values({ mode: o.mode, type: "approval", symbol: o.symbol, title: `سفارش ${o.symbol} به کارگزار ارسال شد`, payload: { orderId } });
  refresh();
  return { ok: true, message: "وضعیت به «ارسال‌شده» تغییر کرد" };
}

export async function updateNoteAction(orderId: number, note: string): Promise<ActionResult> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  await db.update(orders).set({ note: note.trim().slice(0, 2000) || null }).where(eq(orders.id, orderId));
  refresh();
  return { ok: true, message: "یادداشت ذخیره شد" };
}

// ---------- journal ----------

const journalSchema = z.object({
  tradeId: z.number().int(),
  emotion: z.enum(["calm", "fomo", "fear", "greedy", "revenge", "bored"]).nullable(),
  mistakes: z.array(z.enum(MISTAKES)).max(MISTAKES.length),
  lesson: z.string().trim().max(2000).nullable(),
  rating: z.number().int().min(1).max(5).nullable(),
  followedPlan: z.boolean().nullable().optional(),
});

export async function saveJournalAction(input: z.input<typeof journalSchema>): Promise<ActionResult> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  const parsed = journalSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "ورودی نامعتبر" };
  const { tradeId, followedPlan, ...j } = parsed.data;
  await db.insert(journal).values({ tradeId, ...j, lesson: j.lesson || null, updatedAt: new Date() })
    .onConflictDoUpdate({ target: journal.tradeId, set: { ...j, lesson: j.lesson || null, updatedAt: new Date() } });
  if (followedPlan !== undefined) await db.update(trades).set({ followedPlan }).where(eq(trades.id, tradeId));
  refresh();
  return { ok: true, message: "ژورنال ذخیره شد" };
}

// ---------- settings ----------

const settingsSchema = z.object({
  startCapitalToman: z.number().int().positive(),
  maxLossPerTradeToman: z.number().int().positive(),
  maxDailyLossToman: z.number().int().positive(),
  maxPositionPct: z.number().positive().max(100),
  buyFeePct: z.number().min(0).max(5),
  sellFeePct: z.number().min(0).max(5),
  currency: z.enum(["toman", "rial"]),
});

export async function saveSettingsAction(input: z.input<typeof settingsSchema>): Promise<ActionResult> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "ورودی نامعتبر" };
  const v = parsed.data;
  const before = await getSettings();
  const values = {
    startCapitalToman: v.startCapitalToman,
    maxLossPerTradeToman: v.maxLossPerTradeToman,
    maxDailyLossToman: v.maxDailyLossToman,
    maxPositionPct: v.maxPositionPct,
    buyFeePpm: pctToPpm(v.buyFeePct),
    sellFeePpm: pctToPpm(v.sellFeePct),
    currency: v.currency,
    updatedAt: new Date(),
  };
  await db.update(settings).set(values).where(eq(settings.id, 1));
  const changed: string[] = [];
  if (before.maxLossPerTradeToman !== values.maxLossPerTradeToman) changed.push("سقف ضرر هر معامله");
  if (before.maxDailyLossToman !== values.maxDailyLossToman) changed.push("سقف ضرر روزانه");
  if (before.maxPositionPct !== values.maxPositionPct) changed.push("سقف اندازه‌ی پوزیشن");
  if (before.buyFeePpm !== values.buyFeePpm || before.sellFeePpm !== values.sellFeePpm) changed.push("کارمزدها");
  if (before.startCapitalToman !== values.startCapitalToman) changed.push("سرمایه‌ی اولیه");
  if (changed.length) {
    await db.insert(activities).values((["paper", "live"] as const).map((mode) => ({ mode, type: "rule_change" as const, title: `تغییر تنظیمات: ${changed.join("، ")}`, payload: { before: { ...before, passwordHash: undefined, ingestTokenHash: undefined }, after: values } })));
  }
  refresh();
  return { ok: true, message: "تنظیمات ذخیره شد" };
}

export async function changePasswordAction(input: { current: string; next: string }): Promise<ActionResult> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  if (input.next.length < 8) return { ok: false, error: "رمز جدید باید حداقل ۸ کاراکتر باشد" };
  const s = await getSettings();
  if (!verifyPassword(input.current, s.passwordHash ?? process.env.ADMIN_PASSWORD_HASH)) return { ok: false, error: "رمز فعلی اشتباه است" };
  await db.update(settings).set({ passwordHash: hashPassword(input.next), updatedAt: new Date() }).where(eq(settings.id, 1));
  return { ok: true, message: "رمز عبور تغییر کرد" };
}

/** Generates a new ingest token, stores only its hash, and returns it once. */
export async function rotateIngestTokenAction(): Promise<ActionResult<{ token: string }>> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  const token = `td_${randomToken(24)}`;
  await db.update(settings).set({ ingestTokenHash: sha256(token), updatedAt: new Date() }).where(eq(settings.id, 1));
  await db.insert(activities).values((["paper", "live"] as const).map((mode) => ({ mode, type: "rule_change" as const, title: "توکن ورود داده تعویض شد", payload: {} })));
  return { ok: true, data: { token } };
}

export async function getOrderDetailAction(id: number) {
  return getOrderDetail(id);
}

// ---------- CSV import ----------

const CSV_KINDS = ["orders", "trades", "equity", "activities"] as const;

/** Rows are header-keyed objects; empty cells are dropped so optional fields stay optional. */
export async function importCsvAction(input: { mode: "paper" | "live"; kind: (typeof CSV_KINDS)[number]; rows: Record<string, string>[] }) {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  if (!CSV_KINDS.includes(input.kind) || !["paper", "live"].includes(input.mode)) return { ok: false as const, error: "ورودی نامعتبر" };
  if (input.rows.length > 5000) return { ok: false as const, error: "حداکثر ۵۰۰۰ ردیف در هر بار" };
  const { ingest } = await import("@/lib/ingest");
  const rows = input.rows.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== "")));
  const s = await getSettings();
  try {
    const result = await ingest({ mode: input.mode, [input.kind]: rows }, feesOf(s));
    refresh();
    return { ok: true as const, result: result[input.kind] };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "خطا در ورود داده" };
  }
}

/** Deletes every order, fill, trade, journal entry, activity and equity snapshot (both modes). Settings are kept. */
export async function wipeDataAction(confirmText: string): Promise<ActionResult> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  if (confirmText.trim() !== "حذف") return { ok: false, error: "برای تأیید، کلمه‌ی «حذف» را بنویس" };
  await db.execute(sql`truncate ${journal}, ${fills}, ${trades}, ${activities}, ${orders}, equity_snapshots restart identity cascade`);
  refresh();
  return { ok: true, message: "همه‌ی داده‌ها پاک شد" };
}
