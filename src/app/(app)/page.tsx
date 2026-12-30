import {RefreshPortfolio} from "@/components/market-watch";
import {cashRial} from "@/lib/queries";
import {member} from "@/lib/member";
import { Activity as ActivityIcon, CalendarDays, Gauge, LineChart, ShieldAlert, Sun, Target, Wallet } from "lucide-react";
import Link from "next/link";
import { ActivityItem } from "@/components/activity-item";
import { EquityChart, type EquityDatum } from "@/components/charts";
import { EmptyState, Kpi, PageHeader } from "@/components/common";
import { Money, Num, Pnl } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtPct, fmtPrice } from "@/lib/format";
import { fmtJalali, startOfJalaliMonth, startOfTehranDay } from "@/lib/jalali";
import { EXIT_LABEL, MODE_LABEL } from "@/lib/labels";
import { getModeFilter } from "@/lib/mode";
import { feesOf, getAccountValue, getActivities, getEquityCurve, getOpenPositions, getSettings, getTrades } from "@/lib/queries";
import { outcome } from "@/lib/perf/metrics";

export default async function OverviewPage() {
  const mode = await getModeFilter();
  const s = await getSettings();
  const fees = feesOf(s);
  const [allTrades, positions, recent, account] = await Promise.all([
    getTrades({ mode }),
    getOpenPositions(mode, fees),
    getActivities({ mode, limit: 5 }),
    getAccountValue(mode, s),
  ]);
  const curve = await getEquityCurve(mode, s.startCapitalToman, allTrades);

  const now = new Date();
  const incomplete=positions.some(p=>p.marketTime===null);
  if(mode==="paper"&&positions.length&&!incomplete)curve.points.push({ts:now,equity:account.value});
  const dayStart = startOfTehranDay(now).getTime();
  const monthStart = startOfJalaliMonth(now).getTime();
  const todayPnl = allTrades.filter((t) => t.closedAt.getTime() >= dayStart).reduce((a, t) => a + t.pnlToman, 0);
  const monthPnl = allTrades.filter((t) => t.closedAt.getTime() >= monthStart).reduce((a, t) => a + t.pnlToman, 0);
  const wins = allTrades.filter((t) => outcome(t) === "win").length;
  const winRate = allTrades.length ? (wins / allTrades.length) * 100 : null;
  const openRisk = positions.reduce((a, p) => a + Math.max(0, p.riskToman ?? 0), 0);
  const capitalBase = mode === "all" ? s.startCapitalToman : s.startCapitalToman;
  const totalReturn = ((account.value - capitalBase) / capitalBase) * 100;

  let peak = -Infinity;
  const step = Math.max(1, Math.ceil(curve.points.length / 240));
  const equityData: EquityDatum[] = curve.points
    .map((p) => { peak = Math.max(peak, p.equity); return { label: fmtJalali(p.ts), equity: p.equity, peak }; })
    .filter((_, i, a) => i % step === 0 || i === a.length - 1);
  const cash=await cashRial(s.id)/10;
  const holdings=new Map<string,number>();
  for(const p of positions) holdings.set(p.symbol,(holdings.get(p.symbol)??0)+p.qty*p.lastPriceRial/10);
  const invested=[...holdings.values()].reduce((a,b)=>a+b,0);
  const lastTrades = allTrades.slice(-5).reverse();

  return (
    <>
      <RefreshPortfolio/>
      {incomplete&&<p role="alert" className="mb-3 rounded-lg border p-3 text-warn">برای برخی نمادها قیمت بازار در دسترس نیست. ارزش کل و بازده با قیمت خرید آن‌ها تخمینی است.</p>}
      <PageHeader title="داشبورد" description={`نمای کلی حساب ${mode === "all" ? "(همه‌ی حالت‌ها)" : MODE_LABEL[mode]}`}>
        <Button asChild><Link href="/orders/new">خرید تمرینی</Link></Button>
      </PageHeader>

      {mode==="paper" && <Card className="mb-4">
        <CardHeader><CardTitle>کیف پول تمرینی · {(await member()).username}</CardTitle><Link className="text-sm text-primary" href="/account">حساب و مربی</Link></CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-8">
            <div>قدرت خرید<div className="text-xl font-bold text-primary"><Money toman={Math.floor(cash)} /></div></div>
            <div>ارزش سهام پیش از فروش<div className="text-xl font-bold"><Money toman={Math.round(invested)} /></div></div>
          </div>
          <div className="mt-4 grid gap-2 text-sm">
            {Array.from(holdings,([name,value])=><div key={name} className="grid grid-cols-[6rem_1fr_4rem] items-center gap-3">
              <b>{name}</b><div className="rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{width:(100*value/invested)+"%"}}/></div>
              <span dir="ltr">{(value/invested*100).toLocaleString("fa-IR",{maximumFractionDigits:1})}٪</span>
            </div>)}
          </div>
          <p className="text-xs text-muted-foreground mt-2">{invested?"سهم هر نماد از کل سهام بر اساس قیمت بازار":"با اولین خرید، ترکیب سهام اینجا نمایش داده می‌شود."}</p>
        </CardContent>
      </Card>}
      <section aria-label="شاخص‌ها" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="ارزش حساب" icon={Wallet} value={<Money toman={account.value} />} sub={<>سرمایه‌ی اولیه <Money toman={capitalBase} /></>} />
        <Kpi label="بازده کل" icon={LineChart} value={<Pnl pct={totalReturn} />} sub={<Pnl toman={account.value - capitalBase} icon={false} className="font-normal" />} />
        <Kpi label="سود/زیان امروز" icon={Sun} value={<Pnl toman={todayPnl} />} sub="سود و زیان تحقق‌یافته" />
        <Kpi label="سود/زیان این ماه" icon={CalendarDays} value={<Pnl toman={monthPnl} />} sub="ماه شمسی جاری" />
        <Kpi label="نرخ برد" icon={Target} value={<Num>{fmtPct(winRate)}</Num>} sub={<><Num>{wins.toLocaleString("fa-IR")}</Num> برد از <Num>{allTrades.length.toLocaleString("fa-IR")}</Num></>} />
        <Kpi label="ریسک باز" icon={ShieldAlert} value={<Money toman={openRisk} />} sub={<><Num>{fmtPct((openRisk / Math.max(1, account.value)) * 100)}</Num> از حساب، <Num>{positions.length.toLocaleString("fa-IR")}</Num> خرید باز</>} />
      </section>

      <Card className="mt-4">
        <CardHeader><CardTitle>دارایی‌های من</CardTitle><span className="text-xs text-muted-foreground">آخرین معامله در TSETMC • برای فروش روی نماد بزن</span></CardHeader>
        <CardContent className="px-0">
          {positions.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-5 py-2 text-start font-medium">نماد</th>
                    <th className="px-3 py-2 text-start font-medium">تعداد</th>
                    <th className="px-3 py-2 text-start font-medium">میانگین خرید</th>
                    <th className="px-3 py-2 text-start font-medium">آخرین قیمت</th>
                    <th className="px-3 py-2 text-start font-medium">حد ضرر</th>
                    <th className="px-3 py-2 text-start font-medium">سود/زیان باز</th>
                    <th className="px-5 py-2 text-start font-medium">ریسک تا حد ضرر</th>
                  </tr>
                </thead>
                <tbody>
                  {positions.map((p) => (
                    <tr key={p.orderId} className="border-b last:border-0 hover:bg-muted/50">
                      <td className="px-5 py-2.5"><Link href={`/orders?open=${p.orderId}`} className="font-semibold hover:text-primary">{p.symbol}<span className="ms-2 text-xs font-normal text-primary">جزئیات و فروش</span></Link>{mode === "all" ? <Badge className="ms-2" variant={p.mode === "live" ? "loss" : "default"}>{MODE_LABEL[p.mode]}</Badge> : null}<div className="text-xs text-muted-foreground">{p.companyName}</div></td>
                      <td className="px-3 py-2.5"><Num>{p.qty.toLocaleString("fa-IR")}</Num></td>
                      <td className="px-3 py-2.5"><Num>{fmtPrice(p.entryAvgRial)}</Num></td>
                      <td className="px-3 py-2.5">{p.marketTime===null?"بدون قیمت":<><Num>{fmtPrice(p.lastPriceRial)}</Num><div className="text-xs text-muted-foreground">{String(p.marketTime).padStart(6,"0").match(/../g)?.join(":")}</div></>}</td>
                      <td className="px-3 py-2.5"><Num>{fmtPrice(p.stopRial)}</Num></td>
                      <td className="px-3 py-2.5">{p.marketTime===null?"—":<Pnl toman={p.unrealizedToman} pct={p.unrealizedPct} />}</td>
                      <td className="px-5 py-2.5">{p.riskToman !== null ? <Money toman={Math.max(0, p.riskToman)} /> : <Badge variant="loss">بدون حد ضرر</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={Gauge} title="هنوز سهمی در سبد نداری" description="وقتی سفارش خریدی اجرا شود، اینجا نمایش داده می‌شود." />
          )}
        </CardContent>
      </Card>
      <Card className="mt-4">
        <CardHeader>
          <CardTitle>ارزش حساب در طول زمان</CardTitle>
          <span className="text-xs text-muted-foreground">{curve.source === "fills" ? "پس از هر خرید و فروش، با برآورد کارمزد خروج" : "از سود و زیان معاملات بسته‌شده"}، ناحیه‌ی قرمز: افت از سقف</span>
        </CardHeader>
        <CardContent>
          {equityData.length > 1 ? <EquityChart data={equityData} startCapital={capitalBase} /> : <EmptyState icon={LineChart} title="هنوز داده‌ای برای ارزش حساب در طول زمان نیست" description="با اولین معامله، ارزش حساب در طول زمان ساخته می‌شود." href="/orders/new" cta="ثبت سفارش" />}
        </CardContent>
      </Card>



      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>آخرین فعالیت‌ها</CardTitle><Link href="/activity" className="text-xs text-primary hover:underline">همه‌ی فعالیت‌ها</Link></CardHeader>
          <CardContent>
            {recent.length ? <ul className="grid gap-4">{recent.map((a) => <li key={a.id}><ActivityItem a={a} showMode={mode === "all"} /></li>)}</ul> : <EmptyState icon={ActivityIcon} title="هنوز فعالیتی ثبت نشده" />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>آخرین معاملات بسته‌شده</CardTitle><Link href="/journal" className="text-xs text-primary hover:underline">ژورنال</Link></CardHeader>
          <CardContent>
            {lastTrades.length ? (
              <ul className="divide-y">
                {lastTrades.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="font-semibold">{t.symbol}</p>
                      <p className="text-xs text-muted-foreground"><bdi className="num">{fmtJalali(t.closedAt)}</bdi>، {EXIT_LABEL[t.exitReason]}</p>
                    </div>
                    <div className="text-end">
                      <Pnl toman={t.pnlToman} />
                      <p className="text-xs text-muted-foreground"><Pnl pct={t.pnlPct} r={t.rMultiple} icon={false} className="font-normal" /></p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={Target} title="هنوز معامله‌ای بسته نشده" href="/orders/new" cta="اولین سفارش را ثبت کن" />
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
