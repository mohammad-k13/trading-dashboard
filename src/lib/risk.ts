import type { RiskReason } from "./db/schema";
import { fmtMoney, fmtPct, fmtRatio } from "./format";
import { previewOrder, rialToToman, type FeeRates } from "./money";

export type RiskContext = {
  fees: FeeRates;
  maxLossPerTradeToman: number;
  maxDailyLossToman: number;
  maxPositionPct: number;
  cashRial?:number;
  accountValueToman: number;
  /** Realized P/L today (negative = loss), Toman */
  todayPnlToman: number;
  /** Shares currently held in this symbol (same mode) */
  openQty: number;
  marketOpen: boolean;
};

export type OrderInput = {
  side: "buy" | "sell";
  qty: number;
  priceRial: number;
  stopRial?: number | null;
  targetRial?: number | null;
};

export type RiskResult = {
  verdict: "PASS" | "BLOCK";
  reasons: RiskReason[];
  plannedRiskToman: number | null;
  plannedRewardToman: number | null;
  rr: number | null;
  costToman: number;
  feeToman: number;
  riskPctOfCapital: number | null;
};

export const MIN_RR = 1.5;

/** The risk manager: every BLOCK reason is a hard rule; warnings do not block. */
export function evaluateOrder(o: OrderInput, ctx: RiskContext): RiskResult {
  const reasons: RiskReason[] = [];
  const p = previewOrder(o, ctx.fees);
  const risk = p.lossAtStopRial !== null ? rialToToman(p.lossAtStopRial) : null;
  const reward = p.gainAtTargetRial !== null ? rialToToman(p.gainAtTargetRial) : null;
  const cost = rialToToman(p.netRial);
  const block = (code: string, message: string) => reasons.push({ code, level: "block", message });
  const warn = (code: string, message: string) => reasons.push({ code, level: "warn", message });
  const ok = (code: string, message: string) => reasons.push({ code, level: "ok", message });

  if (!(o.qty > 0) || !(o.priceRial > 0)) block("invalid", "تعداد و قیمت باید بزرگ‌تر از صفر باشند.");

  if (o.side === "sell") {
    if (o.qty > ctx.openQty) block("short", `فروش استقراضی مجاز نیست: موجودی این نماد ${ctx.openQty.toLocaleString("fa-IR")} سهم است.`);
    else ok("position", "فروش از موجودی موجود است.");
  } else {
    if (!o.stopRial) block("no_stop", "سفارش خرید بدون حد ضرر مجاز نیست.");
    else if (o.stopRial >= o.priceRial) block("stop_above", "حد ضرر باید پایین‌تر از قیمت خرید باشد.");
    else if (o.stopRial < o.priceRial * 0.85) warn("wide_stop", "حد ضرر بیش از ۱۵٪ با قیمت فاصله دارد.");

    if (o.targetRial && o.targetRial <= o.priceRial) block("target_below", "حد سود باید بالاتر از قیمت خرید باشد.");
    if (!o.targetRial) warn("no_target", "حد سود تعیین نشده است.");

    if (risk !== null && risk > 0) {
      if (risk > ctx.maxLossPerTradeToman) block("max_loss", `ضرر در حد ضرر (${fmtMoney(risk)}) از سقف ضرر هر معامله (${fmtMoney(ctx.maxLossPerTradeToman)}) بیشتر است.`);
      else ok("max_loss", `ضرر در حد ضرر ${fmtMoney(risk)}، زیر سقف ${fmtMoney(ctx.maxLossPerTradeToman)}.`);
      const dayLoss = Math.max(0, -ctx.todayPnlToman);
      if (dayLoss + risk > ctx.maxDailyLossToman) block("daily_loss", `ضرر امروز (${fmtMoney(dayLoss)}) به‌علاوه‌ی ریسک این سفارش از سقف ضرر روزانه (${fmtMoney(ctx.maxDailyLossToman)}) بیشتر می‌شود.`);
    }

    if (ctx.accountValueToman > 0) {
      const posPct = ((cost+ctx.openQty*o.priceRial/10) / ctx.accountValueToman) * 100;
      if (posPct > ctx.maxPositionPct) block("position_size", `اندازه‌ی پوزیشن ${fmtPct(posPct)} سرمایه است؛ سقف ${fmtPct(ctx.maxPositionPct)}.`);
      if (ctx.cashRial!==undefined ? p.grossRial+10*rialToToman(p.feeRial)>ctx.cashRial : cost > ctx.accountValueToman) block("cash", "ارزش سفارش از کل سرمایه بیشتر است.");
    }

    if (p.rr !== null) {
      if (p.rr < 1) block("rr", `نسبت سود به ریسک بعد از کارمزد ${fmtRatio(p.rr)} است؛ کمتر از ۱ مجاز نیست.`);
      else if (p.rr < MIN_RR) warn("rr", `نسبت سود به ریسک ${fmtRatio(p.rr)} است؛ حداقل پیشنهادی ${fmtRatio(MIN_RR)}.`);
      else ok("rr", `نسبت سود به ریسک بعد از کارمزد ${fmtRatio(p.rr)}.`);
    }
  }

  if (!ctx.marketOpen) warn("market_closed", "بازار بسته است. خرید تمرینی همین حالا با قیمت واردشده انجام می‌شود.");


  return {
    verdict: reasons.some((r) => r.level === "block") ? "BLOCK" : "PASS",
    reasons,
    plannedRiskToman: risk,
    plannedRewardToman: reward,
    rr: p.rr !== null ? Math.round(p.rr * 100) / 100 : null,
    costToman: cost,
    feeToman: rialToToman(p.feeRial),
    riskPctOfCapital: risk !== null && ctx.accountValueToman > 0 ? (risk / ctx.accountValueToman) * 100 : null,
  };
}
