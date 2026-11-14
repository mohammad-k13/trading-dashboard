import { BarChart3 } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState, Kpi, PageHeader } from "@/components/common";
import { Money, Num, Pnl } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toFaDigits } from "@/lib/digits";
import { fmtDec, fmtPct, fmtR, fmtRatio } from "@/lib/format";
import { addDays, addJalaliMonths, fmtJalali, fmtJalaliMonth, parseJalali, startOfJalaliMonth, startOfTehranWeek, WEEKDAYS } from "@/lib/jalali";
import { EXIT_LABEL, MISTAKE_LABEL, SOURCE_LABEL, label } from "@/lib/labels";
import { getModeFilter } from "@/lib/mode";
import {
  discipline,
  pnlByExitReason,
  pnlByPeriod,
  pnlBySource,
  pnlBySymbol,
  pnlByTag,
  pnlByWeekday,
  rDistribution,
  summarize,
  type Summary,
} from "@/lib/perf/metrics";
import { MIN_SAMPLE, WEIGHTS, computeVerdict } from "@/lib/perf/score";
import { feesOf, getSettings, getTrades, toPerf } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { PeriodCharts, PeriodPicker, BreakdownCharts } from "./client";

export const metadata: Metadata = { title: "عملکرد" };

type Period = "week" | "month" | "3m" | "all" | "custom";

function resolvePeriod(p: Period, fromS?: string, toS?: string): { from?: Date; to?: Date; prevFrom?: Date; prevTo?: Date; label: string } {
  const now = new Date();
  if (p === "week") {
    const from = startOfTehranWeek(now);
    return { from, prevFrom: addDays(from, -7), prevTo: from, label: "این هفته" };
  }
  if (p === "month") {
    const from = startOfJalaliMonth(now);
    return { from, prevFrom: addJalaliMonths(from, -1), prevTo: from, label: "این ماه" };
  }
  if (p === "3m") {
    const from = addJalaliMonths(startOfJalaliMonth(now), -2);
    return { from, prevFrom: addJalaliMonths(from, -3), prevTo: from, label: "۳ ماه اخیر" };
  }
  if (p === "custom") {
    const from = fromS ? parseJalali(fromS.replace(/-/g, "/")) ?? undefined : undefined;
    const toDay = toS ? parseJalali(toS.replace(/-/g, "/")) ?? undefined : undefined;
    const to = toDay ? addDays(toDay, 1) : undefined;
    if (from && to && to > from) {
      const len = to.getTime() - from.getTime();
      return { from, to, prevFrom: new Date(from.getTime() - len), prevTo: from, label: `${fmtJalali(from)} تا ${fmtJalali(toDay!)}` };
    }
    return { from, to, label: "بازه‌ی دلخواه" };
  }
  return { label: "کل دوره" };
}

function Delta({ cur, prev, kind, invert = false }: { cur: number | null; prev: number | null; kind: "money" | "pct" | "ratio" | "r"; invert?: boolean }) {
  if (cur === null || prev === null || !Number.isFinite(cur) || !Number.isFinite(prev)) return null;
  const d = cur - prev;
  if (Math.abs(d) < 1e-9) return <span className="text-muted-foreground">بدون تغییر نسبت به دوره‌ی قبل</span>;
  const good = invert ? d < 0 : d > 0;
  const text = kind === "money" ? null : kind === "pct" ? fmtPct(d, { signed: true }) : kind === "r" ? fmtR(d) : `${d > 0 ? "+" : "−"}${fmtRatio(Math.abs(d))}`;
  return (
    <span className={good ? "text-profit" : "text-loss"}>
      {kind === "money" ? <Money toman={d} signed /> : <Num>{text}</Num>} <span className="text-muted-foreground">نسبت به دوره‌ی قبل</span>
    </span>
  );
}

export default async function PerformancePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const period = (["week", "month", "3m", "all", "custom"].includes(sp.period ?? "") ? sp.period : "all") as Period;
  const mode = await getModeFilter();
  const s = await getSettings();
  const fees = feesOf(s);
  const range = resolvePeriod(period, sp.from, sp.to);

  const all = await getTrades({ mode });
  const inRange = (t: { closedAt: Date }, from?: Date, to?: Date) => (!from || t.closedAt >= from) && (!to || t.closedAt < to);
  const rows = all.filter((t) => inRange(t, range.from, range.to));
  const trades = rows.map((t) => toPerf(t, fees));
  const capitalAt = (d?: Date) => s.startCapitalToman + all.filter((t) => d && t.closedAt < d).reduce((a, t) => a + t.pnlToman, 0);
  const sum = summarize(trades, capitalAt(range.from));
  const disc = discipline(trades, s.maxLossPerTradeToman);
  const verdict = computeVerdict(sum, disc, trades);

  let prev: Summary | null = null;
  if (range.prevFrom && range.prevTo) {
    const pt = all.filter((t) => inRange(t, range.prevFrom, range.prevTo)).map((t) => toPerf(t, fees));
    prev = pt.length ? summarize(pt, capitalAt(range.prevFrom)) : null;
  }

  const shortDay = (k: string) => toFaDigits(k.slice(5).replace("-", "/"));
  const periodData = {
    day: pnlByPeriod(trades, "day").map((b) => ({ label: shortDay(b.key), pnl: b.pnl, count: b.count })),
    week: pnlByPeriod(trades, "week").map((b) => ({ label: shortDay(b.key), pnl: b.pnl, count: b.count })),
    month: pnlByPeriod(trades, "month").map((b) => ({ label: fmtJalaliMonth(b.key), pnl: b.pnl, count: b.count })),
  };
  let running = 0;
  const cumulative = [...trades].sort((a, b) => a.closedAt.getTime() - b.closedAt.getTime()).map((t) => ({ label: fmtJalali(t.closedAt), value: (running += t.pnlToman) }));
  const symbols = pnlBySymbol(trades);
  const topBottom = symbols.length > 20 ? [...symbols.slice(0, 10), ...symbols.slice(-10)] : symbols;
  const breakdowns = {
    symbols: topBottom.map((b) => ({ label: b.key, pnl: b.pnl, count: b.count })),
    tags: pnlByTag(trades).map((b) => ({ label: b.key, pnl: b.pnl, count: b.count })),
    sources: pnlBySource(trades).map((b) => ({ label: label(SOURCE_LABEL, b.key), pnl: b.pnl, count: b.count })),
    weekdays: pnlByWeekday(trades).map((b) => ({ label: WEEKDAYS[Number(b.key)] ?? b.key, pnl: b.pnl, count: b.count })),
  };
  const exits = pnlByExitReason(trades);
  const rDist = rDistribution(trades);

  const gradeTone = verdict.grade === "A" || verdict.grade === "B" ? "text-profit" : verdict.grade === "C" ? "text-warn" : "text-loss";

  return (
    <>
      <PageHeader title="عملکرد" description="کارنامه‌ی صادقانه: همه‌ی ارقام بعد از کارمزد.">
        <PeriodPicker period={period} from={sp.from} to={sp.to} />
      </PageHeader>

      {sum.count === 0 ? (
        <Card><EmptyState icon={BarChart3} title={`در «${range.label}» معامله‌ی بسته‌شده‌ای نداری`} description="بازه را تغییر بده یا اولین معامله را ثبت و بسته کن." href="/orders/new" cta="ثبت سفارش" /></Card>
      ) : (
        <>
          {/* Verdict */}
          <Card className="mb-4 overflow-hidden" data-testid="verdict">
            <div className="grid gap-0 md:grid-cols-[260px_1fr]">
              <div className="flex flex-col items-center justify-center gap-2 border-b bg-muted/40 p-6 md:border-e md:border-b-0">
                <p className="text-sm font-medium text-muted-foreground">در کل چطور بودم؟</p>
                <ScoreRing score={verdict.score} grade={verdict.grade} toneClass={gradeTone} />
                {verdict.sampleTooSmall ? <Badge variant="warn">نمونه کوچک است (کمتر از <Num>{toFaDigits(MIN_SAMPLE)}</Num> معامله)</Badge> : null}
              </div>
              <div className="p-5">
                <p className="leading-8">{verdict.explanation}</p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-profit">نقاط قوت</h3>
                    <ul className="grid gap-1.5 text-sm">{verdict.strengths.length ? verdict.strengths.map((t) => <li key={t} className="flex gap-2"><span aria-hidden className="text-profit">+</span>{t}</li>) : <li className="text-muted-foreground">نقطه‌ی قوت قابل‌توجهی پیدا نشد.</li>}</ul>
                  </div>
                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-loss">بزرگ‌ترین ضعف‌ها</h3>
                    <ul className="grid gap-1.5 text-sm">{verdict.weaknesses.length ? verdict.weaknesses.map((t) => <li key={t} className="flex gap-2"><span aria-hidden className="text-loss">−</span>{t}</li>) : <li className="text-muted-foreground">ضعف جدی‌ای دیده نشد.</li>}</ul>
                  </div>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {([
                    ["امید ریاضی", verdict.components.expectancy, WEIGHTS.expectancy],
                    ["فاکتور سود", verdict.components.profitFactor, WEIGHTS.profitFactor],
                    ["افت سرمایه", verdict.components.drawdown, WEIGHTS.drawdown],
                    ["انضباط", verdict.components.discipline, WEIGHTS.discipline],
                  ] as const).map(([name, val, w]) => (
                    <div key={name}>
                      <div className="flex justify-between text-xs"><span>{name} <span className="text-muted-foreground">(<Num>{fmtPct(w * 100)}</Num>)</span></span><Num>{toFaDigits(Math.round(val))}</Num></div>
                      <div className="mt-1 h-1.5 rounded-full bg-muted" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(val)} aria-label={name}>
                        <div className={cn("h-full rounded-full", val >= 70 ? "bg-profit" : val >= 45 ? "bg-warn" : "bg-loss")} style={{ width: `${val}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Card>

          {/* Totals */}
          <section aria-label="جمع‌ها" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi label="سود خالص" value={<Pnl toman={sum.net} />} sub={<Delta cur={sum.net} prev={prev?.net ?? null} kind="money" />} />
            <Kpi label="جمع سودها" value={<Money toman={sum.totalProfit} className="text-profit" />} sub={<><Num>{toFaDigits(sum.wins)}</Num> معامله‌ی سودده</>} />
            <Kpi label="جمع ضررها" value={<Money toman={sum.totalLoss} signed className="text-loss" />} sub={<><Num>{toFaDigits(sum.losses)}</Num> معامله‌ی ضررده</>} />
            <Kpi label="کارمزد پرداختی" value={<Money toman={sum.fees} />} sub={<><Num>{fmtPct(sum.totalProfit ? (sum.fees / (sum.net + sum.fees || 1)) * 100 : null)}</Num> از سود ناخالص</>} />
            <Kpi label="تعداد معاملات" value={<Num>{toFaDigits(sum.count)}</Num>} sub={<><Num>{toFaDigits(sum.wins)}</Num> برد، <Num>{toFaDigits(sum.losses)}</Num> باخت، <Num>{toFaDigits(sum.breakeven)}</Num> سربه‌سر</>} />
            <Kpi label="نرخ برد" value={<Num>{fmtPct(sum.winRate)}</Num>} sub={<Delta cur={sum.winRate} prev={prev?.winRate ?? null} kind="pct" />} />
          </section>

          {/* Ratios */}
          <Card className="mt-4">
            <CardHeader><CardTitle>نسبت‌ها</CardTitle><span className="text-xs text-muted-foreground">{range.label}</span></CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3 lg:grid-cols-4">
                <Stat label="میانگین سود / میانگین ضرر"><Money toman={sum.avgWin ?? 0} className="text-profit" /> / <Money toman={sum.avgLoss ?? 0} signed className="text-loss" /><div className="text-xs text-muted-foreground">نسبت <Num>{fmtRatio(sum.payoff)}</Num></div></Stat>
                <Stat label="فاکتور سود"><Num className="text-lg font-bold">{fmtRatio(sum.profitFactor)}</Num><div className="text-xs"><Delta cur={sum.profitFactor} prev={prev?.profitFactor ?? null} kind="ratio" /></div></Stat>
                <Stat label="امید ریاضی هر معامله"><Pnl toman={sum.expectancyToman ?? 0} /> <Num className="text-muted-foreground">{fmtR(sum.expectancyR)}</Num><div className="text-xs"><Delta cur={sum.expectancyR} prev={prev?.expectancyR ?? null} kind="r" /></div></Stat>
                <Stat label="میانگین R"><Num className="text-lg font-bold">{fmtR(sum.avgR)}</Num></Stat>
                <Stat label="بهترین معامله">{sum.best ? <><Pnl toman={sum.best.pnlToman} /> <span className="text-xs text-muted-foreground">{sum.best.symbol}، <Num>{fmtJalali(sum.best.closedAt)}</Num></span></> : "—"}</Stat>
                <Stat label="بدترین معامله">{sum.worst ? <><Pnl toman={sum.worst.pnlToman} /> <span className="text-xs text-muted-foreground">{sum.worst.symbol}، <Num>{fmtJalali(sum.worst.closedAt)}</Num></span></> : "—"}</Stat>
                <Stat label="طولانی‌ترین زنجیره برد / باخت"><Num className="text-profit">{toFaDigits(sum.longestWinStreak)}</Num> / <Num className="text-loss">{toFaDigits(sum.longestLossStreak)}</Num></Stat>
                <Stat label="بیشترین افت سرمایه"><Money toman={-sum.maxDrawdownToman} signed className="text-loss" /> <Num className="text-muted-foreground">({fmtPct(sum.maxDrawdownPct)})</Num><div className="text-xs"><Delta cur={sum.maxDrawdownPct} prev={prev?.maxDrawdownPct ?? null} kind="pct" invert /></div></Stat>
                <Stat label="میانگین نگهداری"><Num>{sum.avgHoldingSessions !== null ? fmtDec(sum.avgHoldingSessions) : "—"}</Num> جلسه</Stat>
              </dl>
            </CardContent>
          </Card>

          <PeriodCharts periodData={periodData} cumulative={cumulative} rDist={rDist} />
          <BreakdownCharts data={breakdowns} />

          <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.4fr]">
            <Card>
              <CardHeader><CardTitle>دلیل خروج</CardTitle></CardHeader>
              <CardContent>
                <ul className="grid gap-3 text-sm">
                  {exits.map((e) => (
                    <li key={e.key}>
                      <div className="flex items-center justify-between">
                        <span>{label(EXIT_LABEL, e.key)} <span className="text-xs text-muted-foreground">(<Num>{toFaDigits(e.count)}</Num>، <Num>{fmtPct((e.count / sum.count) * 100)}</Num>)</span></span>
                        <Pnl toman={e.pnl} />
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary/70" style={{ width: `${(e.count / sum.count) * 100}%` }} /></div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>انضباط</CardTitle><span className="text-xs text-muted-foreground">از ژورنال و برنامه‌ی سفارش‌ها</span></CardHeader>
              <CardContent className="grid gap-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <MiniStat label="با حد ضرر" value={fmtPct(disc.pctWithStop)} good={(disc.pctWithStop ?? 0) >= 90} />
                  <MiniStat label="طبق برنامه" value={fmtPct(disc.pctFollowedPlan)} good={(disc.pctFollowedPlan ?? 0) >= 80} />
                  <MiniStat label="حجم بیش از حد" value={toFaDigits(disc.oversized)} good={disc.oversized === 0} />
                  <MiniStat label="زیر پا گذاشتن قوانین" value={toFaDigits(disc.ruleBreaks)} good={disc.ruleBreaks === 0} />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-md border p-3 text-sm">
                    <p className="text-xs text-muted-foreground">طبق برنامه (<Num>{toFaDigits(disc.followed.count)}</Num> معامله)</p>
                    <Pnl toman={disc.followed.pnl} className="mt-1 text-base" />
                  </div>
                  <div className="rounded-md border p-3 text-sm">
                    <p className="text-xs text-muted-foreground">خارج از برنامه (<Num>{toFaDigits(disc.broke.count)}</Num> معامله)</p>
                    <Pnl toman={disc.broke.pnl} className="mt-1 text-base" />
                  </div>
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-semibold">رایج‌ترین اشتباه‌ها</h3>
                  {disc.mistakes.length ? (
                    <ul className="grid gap-2 text-sm">
                      {disc.mistakes.slice(0, 6).map((m) => (
                        <li key={m.key} className="flex items-center justify-between gap-3">
                          <span>{label(MISTAKE_LABEL, m.key)} <span className="text-xs text-muted-foreground">(<Num>{toFaDigits(m.count)}</Num> بار)</span></span>
                          {m.lossToman < 0 ? <span className="text-xs">ضرر مرتبط <Money toman={m.lossToman} signed className="text-loss" /></span> : null}
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-sm text-muted-foreground">در ژورنال اشتباهی ثبت نشده.</p>}
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{children}</dd>
    </div>
  );
}

function MiniStat({ label, value, good }: { label: string; value: string; good: boolean }) {
  return (
    <div className="rounded-md bg-muted/60 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-lg font-bold", good ? "text-profit" : "text-loss")}><bdi className="num">{value}</bdi> <span aria-hidden className="text-xs">{good ? "✓" : "!"}</span></p>
    </div>
  );
}

function ScoreRing({ score, grade, toneClass }: { score: number; grade: string; toneClass: string }) {
  const r = 52, c = 2 * Math.PI * r;
  return (
    <div className="relative size-36" role="img" aria-label={`نمره ${score} از ۱۰۰، رتبه ${grade}`}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--muted)" strokeWidth="10" />
        <circle cx="60" cy="60" r={r} fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} className={toneClass} />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className={cn("text-4xl font-extrabold", toneClass)} dir="ltr">{grade}</span>
        <span className="num text-sm text-muted-foreground"><bdi>{toFaDigits(score)}</bdi> / ۱۰۰</span>
      </div>
    </div>
  );
}

