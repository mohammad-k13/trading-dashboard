import { fmtMoney, fmtPct, fmtR, fmtRatio, toFaDigits } from "../format";
import { MISTAKE_CLAUSE, SOURCE_LABEL, label } from "../labels";
import type { Discipline, Summary } from "./metrics";
import { pnlBySource, type PerfTrade } from "./metrics";

export const MIN_SAMPLE = 20;

export const WEIGHTS = { expectancy: 0.35, profitFactor: 0.2, drawdown: 0.2, discipline: 0.25 } as const;

const clamp = (x: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, x));
const lerp = (x: number, x0: number, x1: number) => clamp(((x - x0) / (x1 - x0)) * 100);

/** Expectancy in R: −0.5R → 0, +0.5R → 100. Falls back to avg pnl%: −1% → 0, +1% → 100. */
export function expectancyScore(expR: number | null, avgPnlPct: number | null): number {
  if (expR !== null) return lerp(expR, -0.5, 0.5);
  if (avgPnlPct !== null) return lerp(avgPnlPct, -1, 1);
  return 0;
}

/** Profit factor: 0.5 → 0, 2.0 → 100. */
export function profitFactorScore(pf: number | null): number {
  if (pf === null) return 0;
  if (!Number.isFinite(pf)) return 100;
  return lerp(pf, 0.5, 2);
}

/** Max drawdown %: 0% → 100, 30% → 0. */
export function drawdownScore(ddPct: number): number {
  return clamp(100 - (ddPct / 30) * 100);
}

/** Mean of: % with stop, % followed plan, % trades without journaled mistakes. */
export function disciplineScore(d: Discipline, count: number): number {
  const parts: number[] = [];
  if (d.pctWithStop !== null) parts.push(d.pctWithStop);
  if (d.pctFollowedPlan !== null) parts.push(d.pctFollowedPlan);
  if (count > 0) parts.push(100 - (d.tradesWithMistakes / count) * 100);
  return parts.length ? clamp(parts.reduce((a, b) => a + b, 0) / parts.length) : 0;
}

export function grade(score: number): "A" | "B" | "C" | "D" | "F" {
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  if (score >= 40) return "D";
  return "F";
}

export type Point = { text: string; goodness: number };

export type Verdict = {
  score: number;
  grade: ReturnType<typeof grade>;
  components: { expectancy: number; profitFactor: number; drawdown: number; discipline: number };
  sampleTooSmall: boolean;
  explanation: string;
  strengths: string[];
  weaknesses: string[];
};

const pct = (x: number) => fmtPct(x, { digits: 1 }).replace(/٫۰٪$/, "٪");

function candidates(s: Summary, d: Discipline, trades: PerfTrade[]): Point[] {
  const out: Point[] = [];
  if (s.winRate !== null) {
    out.push({ text: `نرخ برد ${pct(s.winRate)} است (${toFaDigits(s.wins)} برد از ${toFaDigits(s.count)} معامله).`, goodness: (s.winRate - 50) / 50 });
  }
  if (s.payoff !== null) {
    out.push({
      text: s.payoff >= 1
        ? `میانگین سود ${fmtRatio(s.payoff)} برابر میانگین ضرر است.`
        : `میانگین ضرر بزرگ‌تر از میانگین سود است (نسبت ${fmtRatio(s.payoff)}).`,
      goodness: Math.max(-1, Math.min(1, s.payoff - 1)),
    });
  }
  if (s.profitFactor !== null) {
    out.push({ text: `فاکتور سود ${fmtRatio(s.profitFactor)} است.`, goodness: Number.isFinite(s.profitFactor) ? Math.max(-1, Math.min(1, (s.profitFactor - 1.2) / 0.8)) : 1 });
  }
  if (s.expectancyR !== null) {
    out.push({ text: `امید ریاضی هر معامله ${fmtR(s.expectancyR)} (${fmtMoney(s.expectancyToman ?? 0, { signed: true })}) است.`, goodness: Math.max(-1, Math.min(1, s.expectancyR / 0.4)) });
  } else if (s.expectancyToman !== null) {
    out.push({ text: `امید ریاضی هر معامله ${fmtMoney(s.expectancyToman, { signed: true })} است.`, goodness: s.expectancyToman > 0 ? 0.4 : -0.4 });
  }
  if (s.count > 0) {
    out.push({ text: `بیشترین افت سرمایه ${pct(s.maxDrawdownPct)} (${fmtMoney(s.maxDrawdownToman)}) بود.`, goodness: (10 - s.maxDrawdownPct) / 15 });
  }
  if (d.pctWithStop !== null) {
    out.push({ text: `${pct(d.pctWithStop)} معاملات حد ضرر داشتند.`, goodness: (d.pctWithStop - 85) / 15 });
  }
  if (d.pctFollowedPlan !== null) {
    out.push({ text: `${pct(d.pctFollowedPlan)} معاملات طبق برنامه بستی.`, goodness: (d.pctFollowedPlan - 75) / 25 });
  }
  if (d.followed.count > 0 && d.broke.count > 0 && d.followed.pnl > d.broke.pnl) {
    out.push({
      text: `معاملات طبق برنامه ${fmtMoney(d.followed.pnl, { signed: true })} و معاملات خارج از برنامه ${fmtMoney(d.broke.pnl, { signed: true })} نتیجه دادند.`,
      goodness: d.broke.pnl < 0 ? -0.7 : -0.2,
    });
  }
  const totalLoss = Math.abs(s.totalLoss);
  const top = [...d.mistakes].sort((a, b) => a.lossToman - b.lossToman)[0];
  if (top && totalLoss > 0 && top.lossToman < 0) {
    const share = (Math.abs(top.lossToman) / totalLoss) * 100;
    if (share >= 15) {
      out.push({ text: `${pct(share)} ضررها از معاملاتی بود که ${label(MISTAKE_CLAUSE, top.key)}.`, goodness: -share / 60 });
    }
  }
  if (s.longestLossStreak >= 4) {
    out.push({ text: `طولانی‌ترین زنجیره ضرر ${toFaDigits(s.longestLossStreak)} معامله پشت‌سرهم بود.`, goodness: -(s.longestLossStreak - 3) / 4 });
  }
  const gross = s.net + s.fees;
  if (gross > 0 && s.fees > 0) {
    const feeShare = (s.fees / gross) * 100;
    if (feeShare >= 30) out.push({ text: `کارمزدها ${pct(feeShare)} سود ناخالص را خوردند؛ تعداد معامله زیاد است یا هدف‌ها کوچک.`, goodness: -feeShare / 80 });
  }
  const sources = pnlBySource(trades).filter((b) => b.count >= 3);
  const bestSrc = sources[0];
  const worstSrc = sources.at(-1);
  if (bestSrc && bestSrc.pnl > 0) {
    out.push({ text: `بهترین منبع «${label(SOURCE_LABEL, bestSrc.key)}» بود: ${fmtMoney(bestSrc.pnl, { signed: true })} در ${toFaDigits(bestSrc.count)} معامله.`, goodness: 0.5 });
  }
  if (worstSrc && worstSrc !== bestSrc && worstSrc.pnl < 0) {
    out.push({ text: `منبع «${label(SOURCE_LABEL, worstSrc.key)}» ضررده بود: ${fmtMoney(worstSrc.pnl, { signed: true })} در ${toFaDigits(worstSrc.count)} معامله.`, goodness: -0.5 });
  }
  return out;
}

export function computeVerdict(s: Summary, d: Discipline, trades: PerfTrade[]): Verdict {
  const avgPct = trades.length ? trades.reduce((a, t) => a + t.pnlPct, 0) / trades.length : null;
  const components = {
    expectancy: expectancyScore(s.expectancyR, avgPct),
    profitFactor: profitFactorScore(s.profitFactor),
    drawdown: s.count ? drawdownScore(s.maxDrawdownPct) : 0,
    discipline: disciplineScore(d, s.count),
  };
  const score = Math.round(
    components.expectancy * WEIGHTS.expectancy +
      components.profitFactor * WEIGHTS.profitFactor +
      components.drawdown * WEIGHTS.drawdown +
      components.discipline * WEIGHTS.discipline,
  );
  const points = candidates(s, d, trades);
  const strengths = points.filter((p) => p.goodness > 0).sort((a, b) => b.goodness - a.goodness).slice(0, 3).map((p) => p.text);
  const weaknesses = points.filter((p) => p.goodness < 0).sort((a, b) => a.goodness - b.goodness).slice(0, 3).map((p) => p.text);
  const g = grade(score);
  const sampleTooSmall = s.count < MIN_SAMPLE;

  const opening =
    s.count === 0
      ? "هنوز معامله بسته‌شده‌ای در این بازه نداری."
      : g === "A"
        ? "عملکردت در این بازه عالی بوده:"
        : g === "B"
          ? "عملکردت خوب است، ولی جای بهتر شدن دارد:"
          : g === "C"
            ? "عملکردت متوسط است:"
            : g === "D"
              ? "عملکردت ضعیف است:"
              : "در این بازه عملکردت ضررده و پرریسک بوده:";
  const body =
    s.count === 0
      ? ""
      : ` در ${toFaDigits(s.count)} معامله، سود خالص ${fmtMoney(s.net, { signed: true })} بعد از کارمزد، نرخ برد ${pct(s.winRate ?? 0)}، فاکتور سود ${fmtRatio(s.profitFactor)} و بیشترین افت سرمایه ${pct(s.maxDrawdownPct)}.` +
        (components.discipline < 60
          ? " مشکل اصلی انضباط است؛ قبل از بهتر کردن سیستم، به برنامه و حد ضرر پایبند بمان."
          : components.expectancy < 50
            ? " انضباطت قابل قبول است، ولی سیستم فعلی امید ریاضی کافی ندارد؛ ستاپ‌ها و نسبت ریسک به ریوارد را بازبینی کن."
            : " همین روند را با همین اندازه‌ی ریسک ادامه بده.");
  const caveat = sampleTooSmall && s.count > 0
    ? ` توجه: فقط ${toFaDigits(s.count)} معامله داری؛ برای قضاوت دست‌کم ${toFaDigits(MIN_SAMPLE)} معامله لازم است و این نمره هنوز قابل اتکا نیست.`
    : "";

  return { score, grade: g, components, sampleTooSmall, explanation: opening + body + caveat, strengths, weaknesses };
}
