import { describe, expect, it } from "vitest";
import { discipline, summarize, type PerfTrade } from "@/lib/perf/metrics";
import {
  MIN_SAMPLE,
  computeVerdict,
  disciplineScore,
  drawdownScore,
  expectancyScore,
  grade,
  profitFactorScore,
} from "@/lib/perf/score";
import { fromJalali } from "@/lib/jalali";

function mk(n: number, f: (k: number) => Partial<PerfTrade>): PerfTrade[] {
  return Array.from({ length: n }, (_, k) => ({
    symbol: "شپنا",
    openedAt: fromJalali(1405, 1 + Math.floor(k / 25), 1 + (k % 25), 9),
    closedAt: fromJalali(1405, 1 + Math.floor(k / 25), 1 + (k % 25), 11),
    pnlToman: 0,
    pnlPct: 0,
    feesToman: 50_000,
    rMultiple: null,
    exitReason: "stop",
    source: "scanner",
    setupTags: [],
    plannedStopRial: 1000,
    followedPlan: true,
    holdingSessions: 3,
    mistakes: [],
    ...f(k),
  }));
}

describe("component scores", () => {
  it("maps expectancy R linearly from −0.5 to +0.5", () => {
    expect(expectancyScore(-0.5, null)).toBe(0);
    expect(expectancyScore(0, null)).toBe(50);
    expect(expectancyScore(0.5, null)).toBe(100);
    expect(expectancyScore(2, null)).toBe(100);
    expect(expectancyScore(null, 0.5)).toBe(75);
    expect(expectancyScore(null, null)).toBe(0);
  });
  it("maps profit factor 0.5→0, 2→100", () => {
    expect(profitFactorScore(0.5)).toBe(0);
    expect(profitFactorScore(1.25)).toBe(50);
    expect(profitFactorScore(Infinity)).toBe(100);
    expect(profitFactorScore(null)).toBe(0);
  });
  it("maps drawdown 0%→100, 30%→0", () => {
    expect(drawdownScore(0)).toBe(100);
    expect(drawdownScore(15)).toBe(50);
    expect(drawdownScore(45)).toBe(0);
  });
  it("averages the discipline parts", () => {
    const d = discipline(mk(4, (k) => ({ plannedStopRial: k === 0 ? null : 1000, followedPlan: k < 2, mistakes: k === 3 ? ["chased"] : [] })));
    // with stop 75, followed 50, no mistakes 75 → 66.67
    expect(disciplineScore(d, 4)).toBeCloseTo(66.67, 1);
  });
  it("grades", () => {
    expect(grade(90)).toBe("A");
    expect(grade(70)).toBe("B");
    expect(grade(55)).toBe("C");
    expect(grade(40)).toBe("D");
    expect(grade(39)).toBe("F");
  });
});

describe("computeVerdict", () => {
  it("scores a strong, disciplined trader high", () => {
    const trades = mk(30, (k) => (k % 2 === 0
      ? { pnlToman: 2_000_000, pnlPct: 2, rMultiple: 2, exitReason: "target" }
      : { pnlToman: -1_000_000, pnlPct: -1, rMultiple: -1 }));
    const v = computeVerdict(summarize(trades, 500_000_000), discipline(trades), trades);
    expect(v.score).toBeGreaterThanOrEqual(85);
    expect(v.grade).toBe("A");
    expect(v.sampleTooSmall).toBe(false);
    expect(v.strengths.length).toBeGreaterThan(0);
    expect(v.explanation).toContain("عالی");
  });

  it("scores an undisciplined losing trader low and names the moved-stop pattern", () => {
    const trades = mk(25, (k) => (k % 3 === 0
      ? { pnlToman: 1_000_000, pnlPct: 1, rMultiple: 0.5 }
      : { pnlToman: -3_000_000, pnlPct: -3, rMultiple: -1.5, followedPlan: false, mistakes: ["moved_stop"] }));
    const v = computeVerdict(summarize(trades, 50_000_000), discipline(trades), trades);
    expect(v.score).toBeLessThan(40);
    expect(v.grade).toBe("F");
    expect(v.weaknesses.join(" ")).toContain("حد ضرر جابه‌جا شد");
    expect(v.weaknesses).toHaveLength(3);
  });

  it("warns when the sample is too small", () => {
    const trades = mk(MIN_SAMPLE - 1, () => ({ pnlToman: 1_000_000, pnlPct: 1, rMultiple: 1 }));
    const v = computeVerdict(summarize(trades, 100_000_000), discipline(trades), trades);
    expect(v.sampleTooSmall).toBe(true);
    expect(v.explanation).toContain("قابل اتکا نیست");
  });

  it("handles no trades", () => {
    const v = computeVerdict(summarize([], 1), discipline([]), []);
    expect(v.score).toBeGreaterThanOrEqual(0);
    expect(v.explanation).toContain("هنوز معامله");
  });
});
