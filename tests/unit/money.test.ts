import { describe, expect, it } from "vitest";
import { DEFAULT_FEES, feeRial, previewOrder, roundTrip } from "@/lib/money";
import { evaluateOrder, type RiskContext } from "@/lib/risk";

describe("fees", () => {
  it("uses ppm with rounding", () => {
    expect(feeRial(1_000_000, 3712)).toBe(3712);
    expect(feeRial(1_000_000, 8800)).toBe(8800);
  });
});

describe("roundTrip", () => {
  it("is net of buy and sell fees and computes R from the stop", () => {
    const rt = roundTrip({ qty: 1000, entryRial: 10_000, exitRial: 11_000, stopRial: 9_500 }, DEFAULT_FEES);
    // buy 10,000,000 + 37,120; sell 11,000,000 − 96,800
    expect(rt.feesRial).toBe(37_120 + 96_800);
    expect(rt.pnlRial).toBe(11_000_000 - 96_800 - 10_037_120);
    // risk = 10,037,120 − (9,500,000 − 83,600) = 620,720
    expect(rt.rMultiple).toBeCloseTo(866_080 / 620_720, 2);
    expect(rt.pnlPct).toBeCloseTo(8.63, 2);
  });
  it("selling at entry loses the fees", () => {
    const rt = roundTrip({ qty: 100, entryRial: 5_000, exitRial: 5_000 });
    expect(rt.pnlRial).toBe(-rt.feesRial);
    expect(rt.rMultiple).toBeNull();
  });
});

describe("previewOrder", () => {
  it("computes loss at stop, gain at target and R:R after fees", () => {
    const p = previewOrder({ side: "buy", qty: 1000, priceRial: 10_000, stopRial: 9_500, targetRial: 11_000 });
    expect(p.netRial).toBe(10_037_120);
    expect(p.lossAtStopRial).toBe(620_720);
    expect(p.gainAtTargetRial).toBe(866_080);
    expect(p.rr).toBeCloseTo(1.395, 3);
  });
});

describe("evaluateOrder", () => {
  const ctx: RiskContext = {
    fees: DEFAULT_FEES,
    maxLossPerTradeToman: 5_000_000,
    maxDailyLossToman: 10_000_000,
    maxPositionPct: 20,
    accountValueToman: 500_000_000,
    todayPnlToman: 0,
    openQty: 0,
    marketOpen: true,
  };
  it("passes a sized order with a stop", () => {
    const r = evaluateOrder({ side: "buy", qty: 100_000, priceRial: 5_000, stopRial: 4_800, targetRial: 5_600 }, ctx);
    expect(r.verdict).toBe("PASS");
    expect(r.plannedRiskToman).toBeGreaterThan(0);
  });
  it("blocks no-stop, oversized, daily-loss and short orders", () => {
    expect(evaluateOrder({ side: "buy", qty: 1000, priceRial: 5_000 }, ctx).reasons.map((r) => r.code)).toContain("no_stop");
    expect(evaluateOrder({ side: "buy", qty: 1_000_000, priceRial: 5_000, stopRial: 4_500, targetRial: 6_500 }, ctx).verdict).toBe("BLOCK");
    const daily = evaluateOrder({ side: "buy", qty: 100_000, priceRial: 5_000, stopRial: 4_800, targetRial: 5_600 }, { ...ctx, todayPnlToman: -9_500_000 });
    expect(daily.reasons.find((r) => r.code === "daily_loss")?.level).toBe("block");
    const short = evaluateOrder({ side: "sell", qty: 10, priceRial: 5_000 }, ctx);
    expect(short.verdict).toBe("BLOCK");
    expect(evaluateOrder({ side: "sell", qty: 10, priceRial: 5_000 }, { ...ctx, openQty: 10 }).verdict).toBe("PASS");
  });
});
