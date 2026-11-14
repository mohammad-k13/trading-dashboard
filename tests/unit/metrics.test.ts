import { describe, expect, it } from "vitest";
import {
  discipline,
  equityFromTrades,
  expectancy,
  maxDrawdown,
  outcome,
  pnlByPeriod,
  pnlByWeekday,
  profitFactor,
  rDistribution,
  streaks,
  summarize,
  type PerfTrade,
} from "@/lib/perf/metrics";
import { fromJalali } from "@/lib/jalali";

let i = 0;
function t(pnlToman: number, extra: Partial<PerfTrade> = {}): PerfTrade {
  i++;
  const closedAt = extra.closedAt ?? fromJalali(1405, 1, 1 + (i % 28), 10);
  return {
    id: i,
    symbol: "فولاد",
    openedAt: closedAt,
    closedAt,
    pnlToman,
    pnlPct: pnlToman / 1_000_000,
    feesToman: 10_000,
    rMultiple: null,
    exitReason: "manual",
    source: "scanner",
    setupTags: [],
    plannedStopRial: 1000,
    followedPlan: true,
    holdingSessions: 2,
    ...extra,
  };
}

describe("outcome", () => {
  it("treats |pnl%| < 0.1 as breakeven", () => {
    expect(outcome({ pnlToman: 500, pnlPct: 0.05 })).toBe("breakeven");
    expect(outcome({ pnlToman: 500_000, pnlPct: 0.5 })).toBe("win");
    expect(outcome({ pnlToman: -500_000, pnlPct: -0.5 })).toBe("loss");
  });
});

describe("profitFactor", () => {
  it("is gross profit / gross loss", () => {
    expect(profitFactor([t(300), t(100), t(-200)])).toBe(2);
  });
  it("is Infinity with only winners and null with no trades", () => {
    expect(profitFactor([t(100)])).toBe(Infinity);
    expect(profitFactor([])).toBeNull();
    expect(profitFactor([t(0, { pnlPct: 0 })])).toBeNull();
  });
});

describe("expectancy", () => {
  it("averages Toman over all trades and R over trades with R", () => {
    const e = expectancy([t(300, { rMultiple: 1.5 }), t(-100, { rMultiple: -0.5 }), t(100)]);
    expect(e.toman).toBeCloseTo(100);
    expect(e.r).toBeCloseTo(0.5);
  });
  it("returns nulls for no trades", () => {
    expect(expectancy([])).toEqual({ toman: null, r: null });
  });
});

describe("streaks", () => {
  it("finds longest win and loss streaks in close order", () => {
    const d = (n: number) => fromJalali(1405, 2, n, 10);
    const trades = [
      t(1e6, { closedAt: d(5) }),
      t(-1e6, { closedAt: d(1) }),
      t(-1e6, { closedAt: d(2) }),
      t(-1e6, { closedAt: d(3) }),
      t(1e6, { closedAt: d(4) }),
      t(1e6, { closedAt: d(6) }),
    ];
    const s = streaks(trades);
    expect(s.loss).toBe(3);
    expect(s.win).toBe(3);
    expect(s.current).toEqual({ kind: "win", length: 3 });
  });
  it("breakeven breaks a streak", () => {
    const d = (n: number) => fromJalali(1405, 2, n, 10);
    const s = streaks([t(1e6, { closedAt: d(1) }), t(0, { pnlPct: 0, closedAt: d(2) }), t(1e6, { closedAt: d(3) })]);
    expect(s.win).toBe(1);
  });
});

describe("maxDrawdown", () => {
  it("measures peak-to-trough in Toman and %", () => {
    const dd = maxDrawdown([100, 120, 90, 110, 80, 130]);
    expect(dd.maxToman).toBe(40);
    expect(dd.maxPct).toBeCloseTo((40 / 120) * 100);
    expect(dd.peakIndex).toBe(1);
    expect(dd.troughIndex).toBe(4);
    expect(dd.series).toEqual([0, 0, -30, -10, -40, 0]);
  });
  it("is zero for a rising curve", () => {
    expect(maxDrawdown([1, 2, 3]).maxToman).toBe(0);
    expect(maxDrawdown([]).maxToman).toBe(0);
  });
});

describe("summarize", () => {
  it("computes totals, ratios and drawdown from start capital", () => {
    const d = (n: number) => fromJalali(1405, 3, n, 10);
    const trades = [
      t(2_000_000, { closedAt: d(1), rMultiple: 2 }),
      t(-1_000_000, { closedAt: d(2), rMultiple: -1 }),
      t(-1_000_000, { closedAt: d(3), rMultiple: -1 }),
      t(3_000_000, { closedAt: d(4), rMultiple: 3 }),
    ];
    const s = summarize(trades, 100_000_000);
    expect(s.count).toBe(4);
    expect(s.wins).toBe(2);
    expect(s.losses).toBe(2);
    expect(s.totalProfit).toBe(5_000_000);
    expect(s.totalLoss).toBe(-2_000_000);
    expect(s.net).toBe(3_000_000);
    expect(s.fees).toBe(40_000);
    expect(s.winRate).toBe(50);
    expect(s.payoff).toBeCloseTo(2.5);
    expect(s.profitFactor).toBeCloseTo(2.5);
    expect(s.expectancyR).toBeCloseTo(0.75);
    expect(s.maxDrawdownToman).toBe(2_000_000);
    expect(s.maxDrawdownPct).toBeCloseTo((2 / 102) * 100);
    expect(s.best?.pnlToman).toBe(3_000_000);
    expect(s.worst?.pnlToman).toBe(-1_000_000);
    expect(s.returnPct).toBeCloseTo(3);
  });
  it("handles an empty set", () => {
    const s = summarize([], 1);
    expect(s.count).toBe(0);
    expect(s.winRate).toBeNull();
    expect(s.profitFactor).toBeNull();
    expect(s.maxDrawdownToman).toBe(0);
  });
});

describe("equityFromTrades", () => {
  it("accumulates in close order", () => {
    const d = (n: number) => fromJalali(1405, 4, n, 10);
    const eq = equityFromTrades([t(5, { closedAt: d(2) }), t(10, { closedAt: d(1) })], 100);
    expect(eq.map((p) => p.equity)).toEqual([110, 115]);
  });
});

describe("grouping", () => {
  it("groups by Jalali month", () => {
    const b = pnlByPeriod([t(1, { closedAt: fromJalali(1405, 1, 31, 10) }), t(2, { closedAt: fromJalali(1405, 2, 1, 10) })], "month");
    expect(b.map((x) => x.key)).toEqual(["1405-01", "1405-02"]);
  });
  it("puts weekdays Saturday-first", () => {
    // 1405/01/01 is a Saturday (2026-03-21)
    const b = pnlByWeekday([t(1, { closedAt: fromJalali(1405, 1, 1, 10) })]);
    expect(b[0]).toMatchObject({ key: "0", count: 1 });
    expect(b).toHaveLength(5);
  });
  it("buckets R multiples", () => {
    const dist = rDistribution([t(1, { rMultiple: -2.5 }), t(1, { rMultiple: 0.5 }), t(1, { rMultiple: 3 }), t(1)]);
    expect(dist.find((b) => b.key === "≤−2")?.count).toBe(1);
    expect(dist.find((b) => b.key === "0…1")?.count).toBe(1);
    expect(dist.find((b) => b.key === "≥3")?.count).toBe(1);
  });
});

describe("discipline", () => {
  it("measures stops, plan adherence and mistakes", () => {
    const trades = [
      t(-3_000_000, { followedPlan: false, mistakes: ["moved_stop"] }),
      t(-1_000_000, { followedPlan: true, plannedStopRial: null, mistakes: ["no_stop"] }),
      t(2_000_000, { followedPlan: true }),
      t(1_000_000, { followedPlan: null, riskToman: 9_000_000 }),
    ];
    const d = discipline(trades, 5_000_000);
    expect(d.pctWithStop).toBe(75);
    expect(d.pctFollowedPlan).toBeCloseTo((2 / 3) * 100);
    expect(d.oversized).toBe(1);
    expect(d.tradesWithMistakes).toBe(2);
    expect(d.mistakes[0]).toMatchObject({ key: "moved_stop", count: 1, lossToman: -3_000_000 });
    expect(d.followed).toEqual({ count: 2, pnl: 1_000_000 });
    expect(d.broke).toEqual({ count: 1, pnl: -3_000_000 });
  });
});
