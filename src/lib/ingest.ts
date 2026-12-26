import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { activities, equitySnapshots, fills, orders, trades, type Mode } from "./db/schema";
import { holdingSessions } from "./market";
import { feeRial, rialToToman, roundTrip, type FeeRates } from "./money";
import { sha256 } from "./password";

/** Accepts ISO strings, unix seconds or unix milliseconds. */
const ts = z.union([z.string(), z.number()]).transform((v, ctx) => {
  const d = typeof v === "number" ? new Date(v < 1e12 ? v * 1000 : v) : new Date(v);
  if (Number.isNaN(d.getTime())) {
    ctx.addIssue({ code: "custom", message: `invalid timestamp: ${v}` });
    return z.NEVER;
  }
  return d;
});
const int = z.coerce.number().transform((n) => Math.round(n));
const optInt = z
  .union([z.coerce.number(), z.null()])
  .optional()
  .transform((n) => (n === null || n === undefined || !Number.isFinite(n) || n === 0 ? null : Math.round(n)));
const tags = z
  .union([z.array(z.string()), z.string()])
  .optional()
  .transform((v) => (Array.isArray(v) ? v : v ? v.split(/[,،|]/) : []).map((s) => s.trim()).filter(Boolean));

const ORDER_STATUS: Record<string, string> = {
  draft: "draft",
  blocked: "blocked",
  approved: "approved",
  sent: "sent",
  open: "sent",
  pending: "sent",
  placed: "sent",
  filled: "filled",
  done: "filled",
  executed: "filled",
  partially_filled: "partially_filled",
  partial: "partially_filled",
  cancelled: "cancelled",
  canceled: "cancelled",
  expired: "expired",
  rejected: "cancelled",
};
const EXIT: Record<string, string> = {
  stop: "stop",
  sl: "stop",
  stop_loss: "stop",
  target: "target",
  tp: "target",
  take_profit: "target",
  manual: "manual",
  time: "time",
  timeout: "time",
};
const SOURCES = ["scanner", "signal", "news", "manual"] as const;
const src = z
  .string()
  .optional()
  .transform((s) =>
    (SOURCES as readonly string[]).includes(s ?? "") ? (s as (typeof SOURCES)[number]) : s === "telegram" ? "signal" : "manual",
  );

export const orderIn = z.object({
  external_id: z.string().min(1).optional(),
  created_at: ts.optional(),
  symbol: z.string().trim().min(1),
  company_name: z.string().optional().nullable(),
  side: z.string().transform((s) => (s.toLowerCase().startsWith("s") ? "sell" : "buy") as "buy" | "sell"),
  qty: int.pipe(z.number().int().positive()),
  price: int.pipe(z.number().int().positive()),
  stop: optInt,
  target: optInt,
  status: z
    .string()
    .optional()
    .transform((s) => (ORDER_STATUS[(s ?? "sent").toLowerCase()] ?? "sent") as typeof orders.$inferInsert.status),
  source: src,
  setup_tags: tags,
  note: z.string().optional().nullable(),
  risk_verdict: z.enum(["PASS", "BLOCK"]).optional().nullable(),
});

export const fillIn = z.object({
  external_id: z.string().min(1).optional(),
  order_external_id: z.string().min(1),
  filled_at: ts,
  qty: int.pipe(z.number().int().positive()),
  price: int.pipe(z.number().int().positive()),
  fee_rial: optInt,
});

export const tradeIn = z.object({
  external_id: z.string().min(1).optional(),
  symbol: z.string().trim().min(1),
  qty: int.pipe(z.number().int().positive()),
  buy: int.pipe(z.number().int().positive()),
  sell: int.pipe(z.number().int().positive()),
  pnl_rial: z.coerce.number().optional().nullable(),
  fees_rial: z.coerce.number().optional().nullable(),
  r: z.union([z.coerce.number(), z.null()]).optional(),
  opened: ts,
  closed: ts,
  reason: z
    .string()
    .optional()
    .transform((s) => (EXIT[(s ?? "").toLowerCase()] ?? "other") as "stop" | "target" | "manual" | "time" | "other"),
  stop: optInt,
  target: optInt,
  followed_plan: z.union([z.boolean(), z.null()]).optional(),
  setup_tags: tags,
  source: src,
});

export const equityIn = z.object({
  t: ts,
  equity: z.coerce.number(),
  cash: z.coerce.number().optional().nullable(),
});

export const activityIn = z.object({
  external_id: z.string().min(1).optional(),
  ts: ts,
  type: z
    .enum(["scan", "news_check", "plan", "risk_check", "order_created", "approval", "fill", "alert", "exit", "note", "rule_change"])
    .catch("note"),
  symbol: z.string().optional().nullable(),
  title: z.string().min(1).max(300),
  payload: z.record(z.string(), z.unknown()).optional(),
});

export const payloadSchema = z.object({
  mode: z.enum(["paper", "live"]),
  orders: z.array(z.unknown()).max(5000).default([]),
  fills: z.array(z.unknown()).max(10000).default([]),
  trades: z.array(z.unknown()).max(5000).default([]),
  equity: z.array(z.unknown()).max(20000).default([]),
  activities: z.array(z.unknown()).max(10000).default([]),
});

export type Counts = { inserted: number; updated: number; skipped: number; errors: { index: number; message: string }[] };
const newCounts = (): Counts => ({ inserted: 0, updated: 0, skipped: 0, errors: [] });

const derivedId = (prefix: string, ...parts: unknown[]) => `${prefix}_${sha256(JSON.stringify(parts)).slice(0, 24)}`;

function same(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  for (const k of Object.keys(b)) {
    const x = a[k],
      y = b[k];
    if (x instanceof Date && y instanceof Date) {
      if (x.getTime() !== y.getTime()) return false;
      continue;
    }
    if (JSON.stringify(x ?? null) !== JSON.stringify(y ?? null)) return false;
  }
  return true;
}

function parseAll<T extends z.ZodType>(schema: T, rows: unknown[], counts: Counts): { i: number; v: z.output<T> }[] {
  const out: { i: number; v: z.output<T> }[] = [];
  rows.forEach((row, i) => {
    const r = schema.safeParse(row);
    if (r.success) out.push({ i, v: r.data });
    else counts.errors.push({ index: i, message: r.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
  });
  return out;
}

/**
 * Upserts by external_id (or a stable hash when missing). Sending the same payload twice
 * changes nothing: identical rows are counted as skipped.
 */
export async function ingest(raw: z.input<typeof payloadSchema>, fees: FeeRates) {
  const p = payloadSchema.parse(raw);
  const mode: Mode = p.mode;
  const result = { orders: newCounts(), fills: newCounts(), trades: newCounts(), equity: newCounts(), activities: newCounts() };

  // Orders
  const ords = parseAll(orderIn, p.orders, result.orders).map(({ i, v }) => ({
    i,
    row: {
      externalId: v.external_id ?? derivedId("ord", mode, v.symbol, v.side, v.qty, v.price, v.created_at?.toISOString() ?? null),
      owner: 1,
      mode,
      symbol: v.symbol,
      companyName: v.company_name ?? null,
      side: v.side,
      qty: v.qty,
      priceRial: v.price,
      stopRial: v.stop,
      targetRial: v.target,
      status: v.status,
      source: v.source,
      setupTags: v.setup_tags,
      note: v.note ?? null,
      riskVerdict: v.risk_verdict ?? null,
      ...(v.created_at ? { createdAt: v.created_at } : {}),
    } satisfies typeof orders.$inferInsert,
  }));
  if (ords.length) {
    const existing = await db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.owner, 1),
          eq(orders.mode, "live"),
          inArray(
            orders.externalId,
            ords.map((o) => o.row.externalId),
          ),
        ),
      );
    const byExt = new Map(existing.map((e) => [e.externalId!, e]));
    for (const { row } of ords) {
      const cur = byExt.get(row.externalId);
      if (!cur) {
        await db.insert(orders).values(row);
        result.orders.inserted++;
      } else if (same(cur, row)) result.orders.skipped++;
      else {
        await db.update(orders).set(row).where(eq(orders.id, cur.id));
        result.orders.updated++;
      }
    }
  }

  // Fills (need their order)
  const fls = parseAll(fillIn, p.fills, result.fills);
  if (fls.length) {
    const orderRows = await db
      .select({ id: orders.id, ext: orders.externalId, side: orders.side, qty: orders.qty, status: orders.status })
      .from(orders)
      .where(
        and(
          eq(orders.owner, 1),
          eq(orders.mode, "live"),
          inArray(
            orders.externalId,
            fls.map((f) => f.v.order_external_id),
          ),
        ),
      );
    const orderBy = new Map(orderRows.map((o) => [o.ext!, o]));
    const rows = fls.flatMap(({ i, v }) => {
      const o = orderBy.get(v.order_external_id);
      if (!o) {
        result.fills.errors.push({ index: i, message: `unknown order_external_id: ${v.order_external_id}` });
        return [];
      }
      const fee = v.fee_rial ?? feeRial(v.qty * v.price, o.side === "buy" ? fees.buyFeePpm : fees.sellFeePpm);
      return [
        {
          orderId: o.id,
          externalId: v.external_id ?? derivedId("fill", o.id, v.filled_at.toISOString(), v.qty, v.price),
          filledAt: v.filled_at,
          qty: v.qty,
          priceRial: v.price,
          feeToman: rialToToman(fee),
        },
      ];
    });
    if (rows.length) {
      const existing = await db
        .select()
        .from(fills)
        .where(
          and(
            inArray(
              fills.orderId,
              db
                .select({ id: orders.id })
                .from(orders)
                .where(and(eq(orders.owner, 1), eq(orders.mode, "live"))),
            ),
            inArray(
              fills.externalId,
              rows.map((r) => r.externalId),
            ),
          ),
        );
      const byExt = new Map(existing.map((e) => [e.externalId!, e]));
      for (const row of rows) {
        const cur = byExt.get(row.externalId);
        if (!cur) {
          await db.insert(fills).values(row);
          result.fills.inserted++;
        } else if (same(cur, row)) result.fills.skipped++;
        else {
          await db.update(fills).set(row).where(eq(fills.id, cur.id));
          result.fills.updated++;
        }
      }
      // keep order status in step with fills
      for (const o of orderRows) {
        const all = await db
          .select({ qty: fills.qty })
          .from(fills)
          .where(
            and(
              inArray(
                fills.orderId,
                db
                  .select({ id: orders.id })
                  .from(orders)
                  .where(and(eq(orders.owner, 1), eq(orders.mode, "live"))),
              ),
              eq(fills.orderId, o.id),
            ),
          );
        const filled = all.reduce((a, f) => a + f.qty, 0);
        const status = filled >= o.qty ? "filled" : filled > 0 ? "partially_filled" : o.status;
        if (status !== o.status) await db.update(orders).set({ status }).where(eq(orders.id, o.id));
      }
    }
  }

  // Trades
  const trs = parseAll(tradeIn, p.trades, result.trades).map(({ v }) => {
    const rt = roundTrip({ qty: v.qty, entryRial: v.buy, exitRial: v.sell, stopRial: v.stop }, fees);
    const pnlRial = v.pnl_rial ?? rt.pnlRial;
    const cost = v.qty * v.buy + feeRial(v.qty * v.buy, fees.buyFeePpm);
    return {
      externalId: v.external_id ?? derivedId("trd", mode, v.symbol, v.qty, v.opened.toISOString(), v.closed.toISOString()),
      owner: 1,
      mode,
      symbol: v.symbol,
      openedAt: v.opened,
      closedAt: v.closed,
      qty: v.qty,
      entryAvgRial: v.buy,
      exitAvgRial: v.sell,
      feesToman: rialToToman(v.fees_rial ?? rt.feesRial),
      pnlToman: rialToToman(pnlRial),
      pnlPct: cost > 0 ? Math.round((pnlRial / cost) * 10_000) / 100 : 0,
      rMultiple: v.r !== undefined && v.r !== null && Number.isFinite(v.r) ? Math.round(v.r * 100) / 100 : rt.rMultiple,
      exitReason: v.reason,
      plannedStopRial: v.stop,
      plannedTargetRial: v.target,
      followedPlan: v.followed_plan ?? null,
      holdingSessions: holdingSessions(v.opened, v.closed),
      setupTags: v.setup_tags,
      source: v.source,
    } satisfies typeof trades.$inferInsert;
  });
  if (trs.length) {
    const existing = await db
      .select()
      .from(trades)
      .where(
        and(
          eq(trades.owner, 1),
          eq(trades.mode, "live"),
          inArray(
            trades.externalId,
            trs.map((t) => t.externalId),
          ),
        ),
      );
    const byExt = new Map(existing.map((e) => [e.externalId!, e]));
    for (const row of trs) {
      const cur = byExt.get(row.externalId);
      if (!cur) {
        await db.insert(trades).values(row);
        result.trades.inserted++;
      } else if (same(cur, row)) result.trades.skipped++;
      else {
        await db.update(trades).set(row).where(eq(trades.id, cur.id));
        result.trades.updated++;
      }
    }
  }

  // Equity snapshots: unique on (ts, mode); values in Rial
  const eqs = parseAll(equityIn, p.equity, result.equity).map(({ v }) => ({
    ts: v.t,
    owner: 1,
    mode,
    equityToman: rialToToman(v.equity),
    cashToman: v.cash != null ? rialToToman(v.cash) : null,
  }));
  if (eqs.length) {
    const existing = await db
      .select()
      .from(equitySnapshots)
      .where(
        and(
          eq(equitySnapshots.owner, 1),
          eq(equitySnapshots.mode, "live"),
          and(
            eq(equitySnapshots.mode, mode),
            inArray(
              equitySnapshots.ts,
              eqs.map((e) => e.ts),
            ),
          ),
        ),
      );
    const byTs = new Map(existing.map((e) => [e.ts.getTime(), e]));
    for (const row of eqs) {
      const cur = byTs.get(row.ts.getTime());
      if (!cur) {
        await db.insert(equitySnapshots).values(row).onConflictDoNothing();
        result.equity.inserted++;
      } else if (cur.equityToman === row.equityToman && cur.cashToman === row.cashToman) result.equity.skipped++;
      else {
        await db.update(equitySnapshots).set(row).where(eq(equitySnapshots.id, cur.id));
        result.equity.updated++;
      }
    }
  }

  // Activities
  const acts = parseAll(activityIn, p.activities, result.activities).map(({ v }) => ({
    externalId: v.external_id ?? derivedId("act", mode, v.ts.toISOString(), v.type, v.title),
    ts: v.ts,
    owner: 1,
    mode,
    type: v.type,
    symbol: v.symbol ?? null,
    title: v.title,
    payload: v.payload ?? {},
  }));
  if (acts.length) {
    const existing = await db
      .select()
      .from(activities)
      .where(
        and(
          eq(activities.owner, 1),
          eq(activities.mode, "live"),
          inArray(
            activities.externalId,
            acts.map((a) => a.externalId),
          ),
        ),
      );
    const byExt = new Map(existing.map((e) => [e.externalId!, e]));
    for (const row of acts) {
      const cur = byExt.get(row.externalId);
      if (!cur) {
        await db.insert(activities).values(row);
        result.activities.inserted++;
      } else if (same(cur, row)) result.activities.skipped++;
      else {
        await db.update(activities).set(row).where(eq(activities.id, cur.id));
        result.activities.updated++;
      }
    }
  }

  return result;
}
