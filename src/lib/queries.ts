import {portfolioHistory} from "./portfolio";
import {uid} from "./member";
import "server-only";
import { and, asc, desc, eq, gte, inArray, lt, sql, type SQL } from "drizzle-orm";
import { db } from "./db";
import {
  activities,
  type equitySnapshots,
  fills,
  journal,
  orders,
  settings,
  trades,
  type Activity,
  type ActivityType,
  type Order,
  type OrderStatus,
  type Settings,
  type Source,
  type Trade,
} from "./db/schema";
import type { ModeFilter } from "./mode";
import type { FeeRates } from "./money";
import { previewOrder, rialToToman } from "./money";
import type { PerfTrade } from "./perf/metrics";
import { startOfTehranDay } from "./jalali";

export async function getSettings(): Promise<Settings> {
  const id=await uid();
  const rows = await db.select().from(settings).where(eq(settings.id, id));
  if (rows[0]) return rows[0];
  const [created] = await db.insert(settings).values({ id }).onConflictDoNothing().returning();
  return created ?? (await db.select().from(settings).where(eq(settings.id, id)))[0]!;
}

export function feesOf(s: Settings): FeeRates {
  return { buyFeePpm: s.buyFeePpm, sellFeePpm: s.sellFeePpm };
}

function modeCond<T extends { mode: typeof orders.mode | typeof trades.mode | typeof activities.mode | typeof equitySnapshots.mode }>(
  table: T,
  mode: ModeFilter,
): SQL | undefined {
  return mode === "all" ? undefined : eq(table.mode, mode);
}

export type TradeRow = Trade & { journal: typeof journal.$inferSelect | null };

export async function getTrades(opts: { mode: ModeFilter; from?: Date; to?: Date }): Promise<TradeRow[]> {
  const conds = [eq(trades.owner,await uid()), modeCond(trades, opts.mode)];
  if (opts.from) conds.push(gte(trades.closedAt, opts.from));
  if (opts.to) conds.push(lt(trades.closedAt, opts.to));
  const rows = await db
    .select({ t: trades, j: journal })
    .from(trades)
    .leftJoin(journal, eq(journal.tradeId, trades.id))
    .where(and(...conds))
    .orderBy(asc(trades.closedAt));
  return rows.map((r) => ({ ...r.t, journal: r.j }));
}

export function toPerf(t: TradeRow, fees?: FeeRates): PerfTrade {
  let riskToman: number | null = null;
  if (t.plannedStopRial && fees) {
    const p = previewOrder({ side: "buy", qty: t.qty, priceRial: t.entryAvgRial, stopRial: t.plannedStopRial }, fees);
    riskToman = p.lossAtStopRial !== null ? rialToToman(p.lossAtStopRial) : null;
  }
  return {
    id: t.id,
    symbol: t.symbol,
    openedAt: t.openedAt,
    closedAt: t.closedAt,
    pnlToman: t.pnlToman,
    pnlPct: t.pnlPct,
    feesToman: t.feesToman,
    rMultiple: t.rMultiple,
    exitReason: t.exitReason,
    source: t.source,
    setupTags: t.setupTags,
    plannedStopRial: t.plannedStopRial,
    followedPlan: t.followedPlan,
    holdingSessions: t.holdingSessions,
    riskToman,
    mistakes: t.journal?.mistakes ?? [],
  };
}

export type OrderFilters = {
  mode: ModeFilter;
  status?: OrderStatus[];
  source?: Source[];
  symbol?: string;
  from?: Date;
  to?: Date;
};

export async function getOrders(f: OrderFilters): Promise<Order[]> {
  const conds = [eq(orders.owner,await uid()), modeCond(orders, f.mode)];
  if (f.status?.length) conds.push(inArray(orders.status, f.status));
  if (f.source?.length) conds.push(inArray(orders.source, f.source));
  if (f.symbol) conds.push(sql`${orders.symbol} ilike ${"%" + f.symbol + "%"}`);
  if (f.from) conds.push(gte(orders.createdAt, f.from));
  if (f.to) conds.push(lt(orders.createdAt, f.to));
  return db.select().from(orders).where(and(...conds)).orderBy(desc(orders.createdAt)).limit(1000);
}

export async function getOrderDetail(id: number, client: Pick<typeof db,"select"> = db, owner?:number) {
  const [order] = await client.select().from(orders).where(and(eq(orders.owner,owner??await uid()),eq(orders.id, id)));
  if (!order) return null;
  const [orderFills, closes] = await Promise.all([
    client.select().from(fills).where(eq(fills.orderId, id)).orderBy(asc(fills.filledAt)),
    client.select().from(trades).where(eq(trades.entryOrderId, id)).orderBy(asc(trades.closedAt)),
  ]);
  const filledQty = orderFills.reduce((a, f) => a + f.qty, 0);
  const closedQty = closes.reduce((a, t) => a + t.qty, 0);
  return { order, fills: orderFills, trades: closes, filledQty, openQty: order.side === "buy" ? filledQty - closedQty : 0 };
}
export type OrderDetail = NonNullable<Awaited<ReturnType<typeof getOrderDetail>>>;

export async function getActivities(opts: { mode: ModeFilter; from?: Date; to?: Date; types?: ActivityType[]; symbol?: string; limit?: number }): Promise<Activity[]> {
  const conds = [eq(activities.owner,await uid()), modeCond(activities, opts.mode)];
  if (opts.from) conds.push(gte(activities.ts, opts.from));
  if (opts.to) conds.push(lt(activities.ts, opts.to));
  if (opts.types?.length) conds.push(inArray(activities.type, opts.types));
  if (opts.symbol) conds.push(eq(activities.symbol, opts.symbol));
  return db.select().from(activities).where(and(...conds)).orderBy(desc(activities.ts)).limit(opts.limit ?? 500);
}

export type Position = {
  orderId: number;
  mode: Order["mode"];
  symbol: string;
  companyName: string | null;
  qty: number;
  entryAvgRial: number;
  stopRial: number | null;
  targetRial: number | null;
  openedAt: Date;
  lastPriceRial: number;
  unrealizedToman: number;
  unrealizedPct: number;
  riskToman: number | null;
};

/** Open long positions: filled buy orders minus the quantity already closed into trades. */
export async function getOpenPositions(mode: ModeFilter, fees: FeeRates): Promise<Position[]> {
  const rows = await db
    .select({
      order: orders,
      // Explicitly qualified: drizzle renders bare column names inside sql``, which would be ambiguous here.
      filledQty: sql<number>`coalesce((select sum(f.qty) from fills f where f.order_id = "orders"."id"), 0)::int`,
      filledValue: sql<string>`coalesce((select sum(f.qty::bigint * f.price_rial) from fills f where f.order_id = "orders"."id"), 0)::bigint`,
      firstFill: sql<string | null>`(select min(f.filled_at) from fills f where f.order_id = "orders"."id")`,
      closedQty: sql<number>`coalesce((select sum(t.qty) from trades t where t.entry_order_id = "orders"."id"), 0)::int`,
    })
    .from(orders)
    .where(and(eq(orders.owner,await uid()),modeCond(orders, mode), eq(orders.side, "buy"), inArray(orders.status, ["filled", "partially_filled"])));
  const open = rows.filter((r) => r.filledQty - r.closedQty > 0);
  if (!open.length) return [];
  const symbols = [...new Set(open.map((r) => r.order.symbol))];
  const last = await db.execute<{ symbol: string; price: string }>(sql`
    select distinct on (symbol) symbol, price from (
      select o.symbol, f.price_rial as price, f.filled_at as ts, f.id as seq from ${fills} f join ${orders} o on o.id = f.order_id
      where o.owner=${await uid()} and (${mode} = 'all' or o.mode::text=${mode})
    ) x where symbol in ${symbols} order by symbol, ts desc, seq desc`);
  const lastBy = new Map([...last].map((r) => [r.symbol, Number(r.price)]));
  return open.map(({ order, filledQty, filledValue, closedQty, firstFill }) => {
    const qty = filledQty - closedQty;
    const entry = Math.round(Number(filledValue) / filledQty);
    const lastPrice = lastBy.get(order.symbol) ?? entry;
    const buy = previewOrder({ side: "buy", qty, priceRial: entry, stopRial: order.stopRial }, fees);
    const sellNet = previewOrder({ side: "sell", qty, priceRial: lastPrice }, fees).netRial;
    const pnlRial = sellNet - buy.netRial;
    return {
      orderId: order.id,
      mode: order.mode,
      symbol: order.symbol,
      companyName: order.companyName,
      qty,
      entryAvgRial: entry,
      stopRial: order.stopRial,
      targetRial: order.targetRial,
      openedAt: firstFill ? new Date(firstFill) : order.createdAt,
      lastPriceRial: lastPrice,
      unrealizedToman: rialToToman(pnlRial),
      unrealizedPct: buy.netRial ? (pnlRial / buy.netRial) * 100 : 0,
      riskToman: buy.lossAtStopRial !== null ? rialToToman(buy.lossAtStopRial) : null,
    };
  });
}

export async function openQtyFor(mode: ModeFilter, symbol: string, fees: FeeRates): Promise<number> {
  const positions = await getOpenPositions(mode, fees);
  return positions.filter((p) => p.symbol === symbol).reduce((a, p) => a + p.qty, 0);
}

export type EquityPoint = { ts: Date; equity: number };

export async function getEquityCurve(mode: ModeFilter, startCapital: number, allTrades?: TradeRow[]){
  if(mode==="paper"){
    const s=await getSettings();
    const events=await db.select({ts:fills.filledAt,price:fills.priceRial,fee:fills.feeToman,qty:fills.qty,symbol:orders.symbol,side:orders.side})
      .from(fills).innerJoin(orders,eq(orders.id,fills.orderId))
      .where(and(eq(orders.owner,s.id),eq(orders.mode,"paper")))
      .orderBy(asc(fills.filledAt),asc(fills.id));
    return {points:portfolioHistory(startCapital,s.sellFeePpm,events),source:"fills"};
  }
  const ts = allTrades ?? (await getTrades({ mode }));
  let running = startCapital;
  const points: EquityPoint[] = ts.map((t) => ({ ts: t.closedAt, equity: (running += t.pnlToman) }));
  const first = ts[0];
  if (first) points.unshift({ ts: first.openedAt, equity: startCapital });
  return { points, source: "trades" };
}

export async function todayRealized(mode: ModeFilter): Promise<number> {
  const from = startOfTehranDay(new Date());
  const [r] = await db
    .select({ s: sql<number>`coalesce(sum(${trades.pnlToman}), 0)::bigint` })
    .from(trades)
    .where(and(eq(trades.owner,await uid()),modeCond(trades, mode), gte(trades.closedAt, from)));
  return Number(r?.s ?? 0);
}

export async function knownSymbols(): Promise<{ symbol: string; companyName: string | null }[]> {
  const rows = await db.execute<{ symbol: string; company_name: string | null }>(
    sql`select distinct on (symbol) symbol, company_name from ${orders} where owner=${await uid()} order by symbol, created_at desc`,
  );
  return [...rows].map((r) => ({ symbol: r.symbol, companyName: r.company_name }));
}

export async function setupTagsInUse(): Promise<string[]> {
  const rows = await db.execute<{ tag: string }>(sql`select distinct unnest(setup_tags) as tag from ${orders} where owner=${await uid()} order by 1`);
  return [...rows].map((r) => r.tag);
}

/** Current account value: last snapshot for a single mode, else start capital + realized + unrealized. */
export async function getAccountValue(mode: ModeFilter, s: Settings): Promise<{ value: number; realized: number; unrealized: number }> {
  const [realizedRow] = await db
    .select({ s: sql<number>`coalesce(sum(${trades.pnlToman}), 0)::bigint` })
    .from(trades)
    .where(and(eq(trades.owner,await uid()),modeCond(trades, mode)));
  const realized = Number(realizedRow?.s ?? 0);
  const positions = await getOpenPositions(mode, feesOf(s));
  const unrealized = positions.reduce((a, p) => a + p.unrealizedToman, 0);
  if(mode==="paper"){
    const net=positions.reduce((sum,p)=>sum+previewOrder({side:"sell",qty:p.qty,priceRial:p.lastPriceRial},feesOf(s)).netRial,0);
    return {value:rialToToman(await cashRial(s.id)+net),realized,unrealized};
  }
  return { value: s.startCapitalToman + realized + unrealized, realized, unrealized };
}

export async function cashRial(owner:number, client:Pick<typeof db,"execute">=db){
  const [r]=await client.execute<{cash:string}>(sql`
    select start_capital_toman*10 + coalesce((
      select sum((case when o.side='buy' then -1 else 1 end) * f.qty::numeric*f.price_rial - f.fee_toman*10)
      from orders o join fills f on f.order_id=o.id
      where o.owner=${owner} and o.mode='paper'
    ),0) as cash from settings where id=${owner}`);
  return Number(r!.cash);
}
