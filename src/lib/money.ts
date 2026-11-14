/** All money math in integer Rial. Toman = Rial / 10 (rounded only at the boundary). */

export type FeeRates = { buyFeePpm: number; sellFeePpm: number };

export const DEFAULT_FEES: FeeRates = { buyFeePpm: 3712, sellFeePpm: 8800 };

export function feeRial(amountRial: number, ppm: number): number {
  return Math.round((amountRial * ppm) / 1_000_000);
}

export function rialToToman(rial: number): number {
  return Math.round(rial / 10);
}

export function ppmToPct(ppm: number): number {
  return ppm / 10_000;
}

export function pctToPpm(pct: number): number {
  return Math.round(pct * 10_000);
}

export type OrderPreview = {
  /** gross value qty×price */
  grossRial: number;
  /** buy: what leaves the account incl. fees; sell: what arrives net of fees */
  netRial: number;
  feeRial: number;
  lossAtStopRial: number | null;
  gainAtTargetRial: number | null;
  rr: number | null;
};

export function previewOrder(
  input: { side: "buy" | "sell"; qty: number; priceRial: number; stopRial?: number | null; targetRial?: number | null },
  fees: FeeRates = DEFAULT_FEES,
): OrderPreview {
  const { side, qty, priceRial } = input;
  const gross = qty * priceRial;
  if (side === "sell") {
    const f = feeRial(gross, fees.sellFeePpm);
    return { grossRial: gross, netRial: gross - f, feeRial: f, lossAtStopRial: null, gainAtTargetRial: null, rr: null };
  }
  const buyFee = feeRial(gross, fees.buyFeePpm);
  const cost = gross + buyFee;
  const exitNet = (px: number) => qty * px - feeRial(qty * px, fees.sellFeePpm);
  const stop = input.stopRial ?? null;
  const target = input.targetRial ?? null;
  const loss = stop !== null && stop > 0 ? cost - exitNet(stop) : null;
  const gain = target !== null && target > 0 ? exitNet(target) - cost : null;
  const rr = loss !== null && gain !== null && loss > 0 ? gain / loss : null;
  return { grossRial: gross, netRial: cost, feeRial: buyFee, lossAtStopRial: loss, gainAtTargetRial: gain, rr };
}

export type RoundTrip = {
  feesRial: number;
  pnlRial: number;
  pnlPct: number;
  rMultiple: number | null;
};

/** Long round trip, net of buy and sell fees. R uses the planned net loss at stop as 1R. */
export function roundTrip(
  input: { qty: number; entryRial: number; exitRial: number; stopRial?: number | null },
  fees: FeeRates = DEFAULT_FEES,
): RoundTrip {
  const { qty, entryRial, exitRial } = input;
  const buyGross = qty * entryRial;
  const sellGross = qty * exitRial;
  const buyFee = feeRial(buyGross, fees.buyFeePpm);
  const sellFee = feeRial(sellGross, fees.sellFeePpm);
  const cost = buyGross + buyFee;
  const pnl = sellGross - sellFee - cost;
  let r: number | null = null;
  const stop = input.stopRial ?? null;
  if (stop !== null && stop > 0 && stop < entryRial) {
    const risk = cost - (qty * stop - feeRial(qty * stop, fees.sellFeePpm));
    if (risk > 0) r = Math.round((pnl / risk) * 100) / 100;
  }
  return {
    feesRial: buyFee + sellFee,
    pnlRial: pnl,
    pnlPct: cost > 0 ? Math.round((pnl / cost) * 10_000) / 100 : 0,
    rMultiple: r,
  };
}
