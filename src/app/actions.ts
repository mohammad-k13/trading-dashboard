"use server";

import { and, eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { uid } from "@/lib/member";
import { members } from "@/lib/db/schema";
import { cashRial } from "@/lib/queries";
import { db } from "@/lib/db";
import { activities, fills, journal, MISTAKES, orders, settings, trades } from "@/lib/db/schema";
import { isMarketOpen, holdingSessions } from "@/lib/market";
import { MODE_COOKIE, type ModeFilter } from "@/lib/mode";
import { feeRial, pctToPpm, rialToToman, roundTrip } from "@/lib/money";
import { hashPassword, randomToken, sha256, verifyPassword } from "@/lib/password";
import { feesOf, getAccountValue, getOrderDetail, getSettings, openQtyFor, todayRealized } from "@/lib/queries";
import {verifyPrice} from "@/lib/tse";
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
  const username = String(form.get("username") ?? "admin")
    .trim()
    .toLowerCase();
  const [user] = await db.select().from(members).where(eq(members.username, username));
  const [s] = user ? await db.select().from(settings).where(eq(settings.id, user.id)) : [];
  const stored = s?.passwordHash ?? (user?.id === 1 ? process.env.ADMIN_PASSWORD_HASH : undefined);
  if (!user?.enabled || !stored || !verifyPassword(password, stored)) {
    await new Promise((r) => setTimeout(r, 600));
    return { error: "رمز عبور اشتباه است." };
  }
  (await cookies()).set(SESSION_COOKIE, await signSession(user.id, user.revision), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  (await cookies()).set(MODE_COOKIE, "paper", { path: "/" });
  redirect(!next.includes("\\") && next.startsWith("/") && !next.startsWith("//") ? next : "/");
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
  const [account, today, openQty] = await Promise.all([getAccountValue(o.mode, s), todayRealized(o.mode), openQtyFor(o.mode, o.symbol, fees)]);
  return evaluateOrder(o, {
    fees,
    maxLossPerTradeToman: s.maxLossPerTradeToman,
    maxDailyLossToman: s.maxDailyLossToman,
    maxPositionPct: s.maxPositionPct,
    cashRial: o.mode==="paper" ? await cashRial(s.id):undefined,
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
  const issue=await verifyPrice(o.symbol,o.priceRial,o); if(issue)return {ok:false,error:issue};
  const previousQty = await openQtyFor(o.mode,o.symbol,feesOf(await getSettings()));
  const risk = await evaluateOrderAction(o);
  const owner = await uid();
  (await cookies()).set(MODE_COOKIE, "paper", { path: "/" });
  if (o.side !== "buy" || o.mode !== "paper") return { ok: false, error: "برای فروش از دارایی‌های من استفاده کن." };
  return db.transaction(async (tx) => {
    const [cfg] = await tx.select().from(settings).where(eq(settings.id, owner)).for("update");
    const [held]=await tx.execute<{qty:string}>(sql`
      select coalesce(sum(f.qty),0) - coalesce((select sum(t.qty) from trades t
        where t.owner=${owner} and t.mode='paper' and t.symbol=${o.symbol} and t.entry_order_id is not null),0) as qty
      from fills f join orders b on b.id=f.order_id
      where b.owner=${owner} and b.mode='paper' and b.side='buy' and b.symbol=${o.symbol}`);
    if(Number(held!.qty)!==previousQty) return {ok:false,error:"تعداد سهم تغییر کرد. دوباره بررسی کن."};
    const total = o.qty * o.priceRial;
    if (!Number.isSafeInteger(total) || o.qty > 2147483647) return { ok: false, error: "مبلغ نامعتبر" };
    const fee = rialToToman(feeRial(total, cfg!.buyFeePpm));
    if (total + fee * 10 > (await cashRial(owner, tx))) return { ok: false, error: "موجودی نقد برای خرید و کارمزد کافی نیست." };
    const [row] = await tx
      .insert(orders)
      .values({
        owner,
        mode: o.mode,
        symbol: o.symbol,
        companyName: o.companyName || null,
        side: o.side,
        qty: o.qty,
        priceRial: o.priceRial,
        stopRial: o.stopRial ?? null,
        targetRial: o.targetRial ?? null,
        status: risk.verdict === "BLOCK" ? "blocked" : "filled",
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
    await tx.insert(activities).values([
      {
        owner,
        mode: o.mode,
        type: "risk_check",
        symbol: o.symbol,
        title: `کنترل ریسک ${o.symbol}: ${risk.verdict === "PASS" ? "تأیید شد" : "مسدود شد"}`,
        payload: { orderId: row!.id, verdict: risk.verdict, reasons: risk.reasons },
      },
      {
        owner,
        mode: o.mode,
        type: "order_created",
        symbol: o.symbol,
        title: `سفارش ${o.side === "buy" ? "خرید" : "فروش"} ${o.qty.toLocaleString("fa-IR")} سهم ${o.symbol} به قیمت ${fmtPrice(o.priceRial)}`,
        payload: { orderId: row!.id },
      },
    ]);
    if (risk.verdict === "PASS") await tx.insert(fills).values({ orderId: row!.id, qty: o.qty, priceRial: o.priceRial, feeToman: fee });
    refresh();
    return { ok: true, data: { id: row!.id, verdict: risk.verdict } };
  });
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
  const original=await getOrderDetail(f.orderId);
  if(!original)return {ok:false,error:"سفارش یافت نشد"};
  const issue=await verifyPrice(original.order.symbol,f.priceRial); if(issue)return {ok:false,error:issue};
  const owner = await uid();
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(settings).where(eq(settings.id, owner)).for("update");
    if (!s) return { ok: false, error: "حساب یافت نشد" };
    const detail = await getOrderDetail(f.orderId, tx, owner);
    if (!detail) return { ok: false, error: "سفارش پیدا نشد" };
    const { order } = detail;
    if (["cancelled", "expired", "filled"].includes(order.status)) return { ok: false, error: "این سفارش قابل اجرا نیست" };
    if (
      order.side !== "buy" ||
      order.status === "blocked" ||
      order.riskVerdict === "BLOCK" ||
      order.mode !== "paper" ||
      detail.trades.length ||
      f.priceRial !== order.priceRial
    )
      return { ok: false, error: "فقط خرید تأییدشده با قیمت ثبت‌شده مجاز است." };
    const total = f.qty * f.priceRial;
    if (!Number.isSafeInteger(total) || total + 10 * rialToToman(feeRial(total, s.buyFeePpm)) > (await cashRial(owner, tx)))
      return { ok: false, error: "موجودی کافی نیست" };
    const remaining = order.qty - detail.filledQty;
    if (f.qty > remaining) return { ok: false, error: `حداکثر ${remaining.toLocaleString("fa-IR")} سهم باقی مانده است` };

    const ppm = order.side === "buy" ? s.buyFeePpm : s.sellFeePpm;
    await tx
      .insert(fills)
      .values({
        orderId: order.id,
        qty: f.qty,
        priceRial: f.priceRial,
        filledAt: new Date(),
        feeToman: rialToToman(feeRial(f.qty * f.priceRial, ppm)),
      });
    await tx
      .update(orders)
      .set({ status: f.qty === remaining ? "filled" : "partially_filled" })
      .where(eq(orders.id, order.id));
    await tx
      .insert(activities)
      .values({
        owner,
        mode: order.mode,
        type: "fill",
        symbol: order.symbol,
        title: `${order.side === "buy" ? "خرید" : "فروش"} ${f.qty.toLocaleString("fa-IR")} سهم ${order.symbol} اجرا شد`,
        payload: { orderId: order.id, priceRial: f.priceRial },
      });
    refresh();
    return { ok: true, message: "اجرا ثبت شد" };
  });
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
  const original=await getOrderDetail(c.orderId);
  if(!original)return {ok:false,error:"سفارش یافت نشد"};
  if(original.order.mode==="paper"){
   const issue=await verifyPrice(original.order.symbol,c.exitPriceRial); if(issue)return {ok:false,error:issue};
  }
  const owner = await uid();
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(settings).where(eq(settings.id, owner)).for("update");
    if (!s) return { ok: false, error: "حساب یافت نشد" };
    const detail = await getOrderDetail(c.orderId, tx, owner);
    if (!detail || detail.order.side !== "buy") return { ok: false, error: "سفارش خرید پیدا نشد" };
    if (c.qty > detail.openQty) return { ok: false, error: `موجودی باز ${detail.openQty.toLocaleString("fa-IR")} سهم است` };
    const { order } = detail;

    if (!Number.isSafeInteger(c.qty * c.exitPriceRial)) return { ok: false, error: "مبلغ نامعتبر" };
    const fees = feesOf(s);
    const entry = Math.round(detail.fills.reduce((a, f) => a + f.qty * f.priceRial, 0) / detail.filledQty);
    const openedAt = detail.fills[0]?.filledAt ?? order.createdAt;
    const closedAt = order.mode==="paper" ? new Date() : c.closedAt ?? new Date();
    if(closedAt<openedAt) return {ok:false,error:"زمان فروش نمی‌تواند قبل از خرید باشد."};
    const rt = roundTrip({ qty: c.qty, entryRial: entry, exitRial: c.exitPriceRial, stopRial: order.stopRial }, fees);

    const tradeId = await (async () => {
      const [sell] = await tx
        .insert(orders)
        .values({
          owner,
          mode: order.mode,
          symbol: order.symbol,
          companyName: order.companyName,
          side: "sell",
          qty: c.qty,
          priceRial: c.exitPriceRial,
          status: "filled",
          source: order.source,
          setupTags: order.setupTags,
          riskVerdict: "PASS",
          riskReasons: [],
          note: `بستن معامله‌ی سفارش #${order.id}`,
        })
        .returning({ id: orders.id });
      await tx
        .insert(fills)
        .values({
          orderId: sell!.id,
          qty: c.qty,
          priceRial: c.exitPriceRial,
          filledAt: closedAt,
          feeToman: rialToToman(feeRial(c.qty * c.exitPriceRial, fees.sellFeePpm)),
        });
      const [t] = await tx
        .insert(trades)
        .values({
          owner,
          mode: order.mode,
          symbol: order.symbol,
          openedAt,
          closedAt,
          qty: c.qty,
          entryAvgRial: entry,
          exitAvgRial: c.exitPriceRial,
          feesToman: rialToToman(rt.feesRial),
          pnlToman: rialToToman(rt.pnlRial),
          pnlPct: rt.pnlPct,
          rMultiple: rt.rMultiple,
          exitReason: c.exitReason,
          plannedStopRial: order.stopRial,
          plannedTargetRial: order.targetRial,
          followedPlan: c.followedPlan,
          holdingSessions: holdingSessions(openedAt, closedAt),
          setupTags: order.setupTags,
          source: order.source,
          entryOrderId: order.id,
        })
        .returning({ id: trades.id });
      await tx
        .insert(activities)
        .values({
          owner,
          mode: order.mode,
          type: "exit",
          symbol: order.symbol,
          title: `خروج از ${order.symbol}: ${rialToToman(rt.pnlRial) >= 0 ? "سود" : "ضرر"} ${Math.abs(rialToToman(rt.pnlRial)).toLocaleString("fa-IR")} تومان`,
          payload: { tradeId: t!.id, orderId: order.id, pnlToman: rialToToman(rt.pnlRial), r: rt.rMultiple },
        });
      return t!.id;
    })();
    refresh();
    return { ok: true, data: { tradeId }, message: "معامله بسته شد" };
  });
}

export async function cancelOrderAction(orderId: number): Promise<ActionResult> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  const [o] = await db
    .update(orders)
    .set({ status: "cancelled" })
    .where(and(and(eq(orders.owner, await uid()), eq(orders.id, orderId)), sql`${orders.status} in ('draft','blocked','approved','sent')`))
    .returning();
  if (!o) return { ok: false, error: "فقط سفارش‌های اجرانشده قابل لغو هستند" };
  await db
    .insert(activities)
    .values({ owner: await uid(), mode: o.mode, type: "note", symbol: o.symbol, title: `سفارش ${o.symbol} لغو شد`, payload: { orderId } });
  refresh();
  return { ok: true, message: "سفارش لغو شد" };
}

export async function markSentAction(orderId: number): Promise<ActionResult> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  const [o] = await db
    .update(orders)
    .set({ status: "sent" })
    .where(and(and(eq(orders.owner, await uid()), eq(orders.id, orderId)), sql`${orders.status} in ('draft','approved')`))
    .returning();
  if (!o) return { ok: false, error: "این سفارش قابل ارسال نیست" };
  await db
    .insert(activities)
    .values({
      owner: await uid(),
      mode: o.mode,
      type: "approval",
      symbol: o.symbol,
      title: `سفارش ${o.symbol} به کارگزار ارسال شد`,
      payload: { orderId },
    });
  refresh();
  return { ok: true, message: "وضعیت به «ارسال‌شده» تغییر کرد" };
}

export async function updateNoteAction(orderId: number, note: string): Promise<ActionResult> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  await db
    .update(orders)
    .set({ note: note.trim().slice(0, 2000) || null })
    .where(and(eq(orders.owner, await uid()), eq(orders.id, orderId)));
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
  if (
    !(
      await db
        .select()
        .from(trades)
        .where(and(eq(trades.id, tradeId), eq(trades.owner, await uid())))
    ).length
  )
    return { ok: false, error: "معامله پیدا نشد" };
  await db
    .insert(journal)
    .values({ tradeId, ...j, lesson: j.lesson || null, updatedAt: new Date() })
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
    startCapitalToman: before.startCapitalToman,
    maxLossPerTradeToman: v.maxLossPerTradeToman,
    maxDailyLossToman: v.maxDailyLossToman,
    maxPositionPct: v.maxPositionPct,
    buyFeePpm: pctToPpm(v.buyFeePct),
    sellFeePpm: pctToPpm(v.sellFeePct),
    currency: v.currency,
    updatedAt: new Date(),
  };
  await db
    .update(settings)
    .set(values)
    .where(eq(settings.id, await uid()));
  const changed: string[] = [];
  if (before.maxLossPerTradeToman !== values.maxLossPerTradeToman) changed.push("سقف ضرر هر معامله");
  if (before.maxDailyLossToman !== values.maxDailyLossToman) changed.push("سقف ضرر روزانه");
  if (before.maxPositionPct !== values.maxPositionPct) changed.push("سقف اندازه‌ی پوزیشن");
  if (before.buyFeePpm !== values.buyFeePpm || before.sellFeePpm !== values.sellFeePpm) changed.push("کارمزدها");
  if (before.startCapitalToman !== values.startCapitalToman) changed.push("سرمایه‌ی اولیه");
  if (changed.length) {
    const owner = await uid();
    await db
      .insert(activities)
      .values(
        (["paper", "live"] as const).map((mode) => ({
          owner,
          mode,
          type: "rule_change" as const,
          title: `تغییر تنظیمات: ${changed.join("، ")}`,
          payload: { before: { ...before, passwordHash: undefined, ingestTokenHash: undefined }, after: values },
        })),
      );
  }
  refresh();
  return { ok: true, message: "تنظیمات ذخیره شد" };
}

export async function changePasswordAction(input: { current: string; next: string }): Promise<ActionResult> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  if (input.next.length < 8) return { ok: false, error: "رمز جدید باید حداقل ۸ کاراکتر باشد" };
  const s = await getSettings();
  if (!verifyPassword(input.current, s.passwordHash ?? process.env.ADMIN_PASSWORD_HASH)) return { ok: false, error: "رمز فعلی اشتباه است" };
  await db
    .update(settings)
    .set({ passwordHash: hashPassword(input.next), updatedAt: new Date() })
    .where(eq(settings.id, await uid()));
  return { ok: true, message: "رمز عبور تغییر کرد" };
}

/** Generates a new ingest token, stores only its hash, and returns it once. */
export async function rotateIngestTokenAction(): Promise<ActionResult<{ token: string }>> {
  if (isDemo()) return { ok: false as const, error: DEMO_MESSAGE };
  if ((await uid()) !== 1) return { ok: false, error: "فقط مدیر" };
  const token = `td_${randomToken(24)}`;
  await db
    .update(settings)
    .set({ ingestTokenHash: sha256(token), updatedAt: new Date() })
    .where(eq(settings.id, await uid()));
  const owner = await uid();
  await db
    .insert(activities)
    .values(
      (["paper", "live"] as const).map((mode) => ({ owner, mode, type: "rule_change" as const, title: "توکن ورود داده تعویض شد", payload: {} })),
    );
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
  if ((await uid()) !== 1 || input.mode !== "live") return { ok: false as const, error: "ورود فایل فقط برای آرشیو واقعی مدیر مجاز است." };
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
  const owner = await uid();
  await db.transaction(async (tx) => {
    await tx.select().from(settings).where(eq(settings.id, owner)).for("update");
    await tx.execute(sql`delete from journal where trade_id in (select id from trades where owner=${owner})`);
    await tx.execute(sql`delete from fills where order_id in (select id from orders where owner=${owner})`);
    await tx.delete(trades).where(eq(trades.owner, owner));
    await tx.delete(orders).where(eq(orders.owner, owner));
    await tx.delete(activities).where(eq(activities.owner, owner));
    await tx.execute(sql`delete from equity_snapshots where owner=${owner}`);
  });
  refresh();
  return { ok: true, message: "همه‌ی داده‌ها پاک شد" };
}
