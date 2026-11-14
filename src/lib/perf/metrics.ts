import { dayKey, monthKey, tehranParts, weekKey } from "../jalali";

/** The subset of a trade the performance math needs. Money in Toman. */
export type PerfTrade = {
  id?: number;
  symbol: string;
  openedAt: Date;
  closedAt: Date;
  pnlToman: number;
  pnlPct: number;
  feesToman: number;
  rMultiple: number | null;
  exitReason: string;
  source: string;
  setupTags: string[];
  plannedStopRial: number | null;
  followedPlan: boolean | null;
  holdingSessions: number | null;
  /** Planned risk in Toman, if known (used to flag oversized trades). */
  riskToman?: number | null;
  mistakes?: string[];
};

/** |pnl%| under this counts as breakeven. */
export const BREAKEVEN_PCT = 0.1;

export type Outcome = "win" | "loss" | "breakeven";

export function outcome(t: Pick<PerfTrade, "pnlPct" | "pnlToman">): Outcome {
  if (Math.abs(t.pnlPct) < BREAKEVEN_PCT) return "breakeven";
  return t.pnlToman > 0 ? "win" : "loss";
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const avg = (xs: number[]) => (xs.length ? sum(xs) / xs.length : null);

export function byClose<T extends Pick<PerfTrade, "closedAt">>(trades: T[]): T[] {
  return [...trades].sort((a, b) => a.closedAt.getTime() - b.closedAt.getTime());
}

/** Sum of winners / |sum of losers|. Infinity with winners and no losers; null with no trades. */
export function profitFactor(trades: Pick<PerfTrade, "pnlToman">[]): number | null {
  if (!trades.length) return null;
  const gains = sum(trades.filter((t) => t.pnlToman > 0).map((t) => t.pnlToman));
  const losses = Math.abs(sum(trades.filter((t) => t.pnlToman < 0).map((t) => t.pnlToman)));
  if (losses === 0) return gains > 0 ? Infinity : null;
  return gains / losses;
}

/** Average net P/L per trade, in Toman and in R (R only over trades that have one). */
export function expectancy(trades: Pick<PerfTrade, "pnlToman" | "rMultiple">[]): { toman: number | null; r: number | null } {
  const rs = trades.map((t) => t.rMultiple).filter((r): r is number => r !== null && Number.isFinite(r));
  return { toman: avg(trades.map((t) => t.pnlToman)), r: avg(rs) };
}

/** Longest consecutive win and loss streaks, in close order. Breakevens break both. */
export function streaks(trades: PerfTrade[]): { win: number; loss: number; current: { kind: Outcome | null; length: number } } {
  let win = 0, loss = 0, run = 0;
  let kind: Outcome | null = null;
  for (const t of byClose(trades)) {
    const o = outcome(t);
    run = o === kind ? run + 1 : 1;
    kind = o;
    if (o === "win") win = Math.max(win, run);
    if (o === "loss") loss = Math.max(loss, run);
  }
  return { win, loss, current: { kind, length: kind ? run : 0 } };
}

export type Drawdown = { maxToman: number; maxPct: number; peakIndex: number; troughIndex: number; series: number[] };

/** Max peak-to-trough decline of an equity series (Toman). series[i] = drawdown at i (≤ 0). */
export function maxDrawdown(equity: number[]): Drawdown {
  let peak = -Infinity, peakIdx = 0;
  let best: Drawdown = { maxToman: 0, maxPct: 0, peakIndex: 0, troughIndex: 0, series: [] };
  const series: number[] = [];
  equity.forEach((v, i) => {
    if (v > peak) { peak = v; peakIdx = i; }
    const dd = v - peak;
    series.push(dd);
    if (-dd > best.maxToman) {
      best = { ...best, maxToman: -dd, maxPct: peak > 0 ? (-dd / peak) * 100 : 0, peakIndex: peakIdx, troughIndex: i };
    }
  });
  return { ...best, series };
}

/** Equity after each closed trade, starting from capital. */
export function equityFromTrades(trades: PerfTrade[], startCapital: number): { ts: Date; equity: number }[] {
  let eq = startCapital;
  return byClose(trades).map((t) => ({ ts: t.closedAt, equity: (eq += t.pnlToman) }));
}

export type Summary = {
  count: number;
  wins: number;
  losses: number;
  breakeven: number;
  totalProfit: number;
  totalLoss: number;
  net: number;
  fees: number;
  winRate: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  /** avgWin / |avgLoss| */
  payoff: number | null;
  profitFactor: number | null;
  expectancyToman: number | null;
  expectancyR: number | null;
  avgR: number | null;
  best: PerfTrade | null;
  worst: PerfTrade | null;
  longestWinStreak: number;
  longestLossStreak: number;
  maxDrawdownToman: number;
  maxDrawdownPct: number;
  avgHoldingSessions: number | null;
  returnPct: number | null;
};

export function summarize(trades: PerfTrade[], startCapital: number): Summary {
  const wins = trades.filter((t) => outcome(t) === "win");
  const losses = trades.filter((t) => outcome(t) === "loss");
  const totalProfit = sum(trades.filter((t) => t.pnlToman > 0).map((t) => t.pnlToman));
  const totalLoss = sum(trades.filter((t) => t.pnlToman < 0).map((t) => t.pnlToman));
  const avgWin = avg(wins.map((t) => t.pnlToman));
  const avgLoss = avg(losses.map((t) => t.pnlToman));
  const exp = expectancy(trades);
  const st = streaks(trades);
  const eq = equityFromTrades(trades, startCapital).map((p) => p.equity);
  const dd = maxDrawdown([startCapital, ...eq]);
  const sorted = [...trades].sort((a, b) => b.pnlToman - a.pnlToman);
  const holding = trades.map((t) => t.holdingSessions).filter((h): h is number => h !== null);
  const net = totalProfit + totalLoss;
  return {
    count: trades.length,
    wins: wins.length,
    losses: losses.length,
    breakeven: trades.length - wins.length - losses.length,
    totalProfit,
    totalLoss,
    net,
    fees: sum(trades.map((t) => t.feesToman)),
    winRate: trades.length ? (wins.length / trades.length) * 100 : null,
    avgWin,
    avgLoss,
    payoff: avgWin !== null && avgLoss !== null && avgLoss !== 0 ? avgWin / Math.abs(avgLoss) : null,
    profitFactor: profitFactor(trades),
    expectancyToman: exp.toman,
    expectancyR: exp.r,
    avgR: exp.r,
    best: sorted[0] ?? null,
    worst: sorted.at(-1) ?? null,
    longestWinStreak: st.win,
    longestLossStreak: st.loss,
    maxDrawdownToman: dd.maxToman,
    maxDrawdownPct: dd.maxPct,
    avgHoldingSessions: avg(holding),
    returnPct: startCapital > 0 ? (net / startCapital) * 100 : null,
  };
}

export type Bucket = { key: string; label?: string; pnl: number; count: number; wins: number };

function groupPnl<T extends PerfTrade>(trades: T[], keyOf: (t: T) => string | string[]): Bucket[] {
  const map = new Map<string, Bucket>();
  for (const t of trades) {
    const keys = keyOf(t);
    for (const key of Array.isArray(keys) ? keys : [keys]) {
      const b = map.get(key) ?? { key, pnl: 0, count: 0, wins: 0 };
      b.pnl += t.pnlToman;
      b.count += 1;
      if (outcome(t) === "win") b.wins += 1;
      map.set(key, b);
    }
  }
  return [...map.values()];
}

export function pnlByPeriod(trades: PerfTrade[], period: "day" | "week" | "month"): Bucket[] {
  const fn = period === "day" ? dayKey : period === "week" ? weekKey : monthKey;
  return groupPnl(trades, (t) => fn(t.closedAt)).sort((a, b) => a.key.localeCompare(b.key));
}

export const pnlBySymbol = (trades: PerfTrade[]) => groupPnl(trades, (t) => t.symbol).sort((a, b) => b.pnl - a.pnl);
export const pnlBySource = (trades: PerfTrade[]) => groupPnl(trades, (t) => t.source).sort((a, b) => b.pnl - a.pnl);
export const pnlByExitReason = (trades: PerfTrade[]) => groupPnl(trades, (t) => t.exitReason).sort((a, b) => b.count - a.count);
export const pnlByTag = (trades: PerfTrade[]) =>
  groupPnl(trades, (t) => (t.setupTags.length ? t.setupTags : ["بدون تگ"])).sort((a, b) => b.pnl - a.pnl);

/** Weekday of the close, Saturday-first (0..4 are trading days). */
export function pnlByWeekday(trades: PerfTrade[]): Bucket[] {
  const buckets = groupPnl(trades, (t) => String(tehranParts(t.closedAt).weekday));
  return [0, 1, 2, 3, 4, 5, 6]
    .map((d) => buckets.find((b) => b.key === String(d)) ?? { key: String(d), pnl: 0, count: 0, wins: 0 })
    .filter((b) => Number(b.key) <= 4 || b.count > 0);
}

export const R_BUCKETS = [
  { key: "≤−2", min: -Infinity, max: -2 },
  { key: "−2…−1", min: -2, max: -1 },
  { key: "−1…0", min: -1, max: 0 },
  { key: "0…1", min: 0, max: 1 },
  { key: "1…2", min: 1, max: 2 },
  { key: "2…3", min: 2, max: 3 },
  { key: "≥3", min: 3, max: Infinity },
] as const;

export function rDistribution(trades: PerfTrade[]): { key: string; count: number; positive: boolean }[] {
  return R_BUCKETS.map((b) => ({
    key: b.key,
    positive: b.min >= 0,
    count: trades.filter((t) => t.rMultiple !== null && t.rMultiple >= b.min && t.rMultiple < b.max).length,
  }));
}

export type Discipline = {
  pctWithStop: number | null;
  pctFollowedPlan: number | null;
  oversized: number;
  ruleBreaks: number;
  tradesWithMistakes: number;
  mistakes: { key: string; count: number; lossToman: number }[];
  followed: { count: number; pnl: number };
  broke: { count: number; pnl: number };
};

export function discipline(trades: PerfTrade[], maxLossPerTradeToman?: number): Discipline {
  const n = trades.length;
  const withPlanInfo = trades.filter((t) => t.followedPlan !== null);
  const mistakeMap = new Map<string, { key: string; count: number; lossToman: number }>();
  for (const t of trades) {
    for (const m of t.mistakes ?? []) {
      const e = mistakeMap.get(m) ?? { key: m, count: 0, lossToman: 0 };
      e.count += 1;
      if (t.pnlToman < 0) e.lossToman += t.pnlToman;
      mistakeMap.set(m, e);
    }
  }
  const followed = trades.filter((t) => t.followedPlan === true);
  const broke = trades.filter((t) => t.followedPlan === false);
  return {
    pctWithStop: n ? (trades.filter((t) => t.plannedStopRial !== null && t.plannedStopRial > 0).length / n) * 100 : null,
    pctFollowedPlan: withPlanInfo.length ? (followed.length / withPlanInfo.length) * 100 : null,
    oversized: trades.filter(
      (t) =>
        (t.mistakes ?? []).includes("oversized") ||
        (maxLossPerTradeToman !== undefined && t.riskToman != null && t.riskToman > maxLossPerTradeToman),
    ).length,
    ruleBreaks: trades.filter((t) => (t.mistakes ?? []).includes("broke_rules")).length,
    tradesWithMistakes: trades.filter((t) => (t.mistakes ?? []).length > 0).length,
    mistakes: [...mistakeMap.values()].sort((a, b) => b.count - a.count),
    followed: { count: followed.length, pnl: sum(followed.map((t) => t.pnlToman)) },
    broke: { count: broke.length, pnl: sum(broke.map((t) => t.pnlToman)) },
  };
}
