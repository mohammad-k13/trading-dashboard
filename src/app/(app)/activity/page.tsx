import { Activity as ActivityIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActivityItem } from "@/components/activity-item";
import { EmptyState, PageHeader } from "@/components/common";
import { Num, Pnl } from "@/components/money";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ActivityType } from "@/lib/db/schema";
import { addDays, dayKey, dayKeyToDate, fmtJalaliLong, startOfTehranDay, startOfTehranWeek } from "@/lib/jalali";
import { EXIT_LABEL } from "@/lib/labels";
import { getModeFilter } from "@/lib/mode";
import { getActivities, getTrades } from "@/lib/queries";
import { ActivityFilters, DaySheet, Heatmap, type HeatCell } from "./client";

export const metadata: Metadata = { title: "فعالیت‌ها" };

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const mode = await getModeFilter();
  const days = Math.min(365, Math.max(7, Number(sp.days) || 30));
  const types = (sp.type ?? "").split(",").filter(Boolean) as ActivityType[];
  const today = startOfTehranDay(new Date());
  const heatStart = startOfTehranWeek(addDays(today, -7 * 52));

  const [items, yearTrades] = await Promise.all([
    getActivities({ mode, from: addDays(today, -days + 1), types, symbol: sp.symbol || undefined, limit: 1500 }),
    getTrades({ mode, from: heatStart }),
  ]);

  const byDay = new Map<string, HeatCell>();
  for (const t of yearTrades) {
    const k = dayKey(t.closedAt);
    const c = byDay.get(k) ?? { key: k, pnl: 0, trades: 0 };
    c.pnl += t.pnlToman;
    c.trades += 1;
    byDay.set(k, c);
  }
  const cells: HeatCell[] = [];
  for (let d = heatStart; d <= today; d = addDays(d, 1)) {
    const k = dayKey(d);
    cells.push(byDay.get(k) ?? { key: k, pnl: 0, trades: 0 });
  }

  const groups = new Map<string, typeof items>();
  for (const a of items) {
    const k = dayKey(a.ts);
    groups.set(k, [...(groups.get(k) ?? []), a]);
  }

  // Day detail (heatmap click)
  let dayPanel: React.ReactNode = null;
  if (sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day)) {
    const from = dayKeyToDate(sp.day);
    const [dayActs, dayTrades] = await Promise.all([getActivities({ mode, from, to: addDays(from, 1) }), getTrades({ mode, from, to: addDays(from, 1) })]);
    const net = dayTrades.reduce((a, t) => a + t.pnlToman, 0);
    dayPanel = (
      <DaySheet title={fmtJalaliLong(from, true)}>
        <div className="grid gap-5 text-sm">
          <div className="flex items-center justify-between rounded-md bg-muted px-4 py-3">
            <span>سود/زیان خالص روز</span>
            <Pnl toman={net} />
          </div>
          <section>
            <h3 className="mb-2 font-semibold">معاملات بسته‌شده</h3>
            {dayTrades.length ? (
              <ul className="divide-y rounded-md border">
                {dayTrades.map((t) => (
                  <li key={t.id} className="flex items-center justify-between px-3 py-2">
                    <span><b>{t.symbol}</b><span className="text-xs text-muted-foreground">، {EXIT_LABEL[t.exitReason]}</span></span>
                    <Pnl toman={t.pnlToman} r={t.rMultiple} />
                  </li>
                ))}
              </ul>
            ) : <p className="text-muted-foreground">معامله‌ای در این روز بسته نشد.</p>}
          </section>
          <section>
            <h3 className="mb-2 font-semibold">فعالیت‌ها</h3>
            {dayActs.length ? <ul className="grid gap-3">{[...dayActs].reverse().map((a) => <li key={a.id}><ActivityItem a={a} showMode={mode === "all"} /></li>)}</ul> : <p className="text-muted-foreground">فعالیتی ثبت نشده.</p>}
          </section>
        </div>
      </DaySheet>
    );
  }

  return (
    <>
      <PageHeader title="فعالیت‌ها" description="هر کاری که کردی، به ترتیب زمان. روی هر روز تقویم کلیک کن تا جزئیاتش را ببینی." />

      <Card className="mb-4">
        <CardHeader><CardTitle>تقویم معاملات</CardTitle><span className="text-xs text-muted-foreground">رنگ: سود/زیان خالص روز، شدت: اندازه</span></CardHeader>
        <CardContent><Heatmap cells={cells} /></CardContent>
      </Card>

      <ActivityFilters />

      <Card>
        <CardContent className="pt-5">
          {groups.size ? (
            <ol className="relative grid gap-6">
              {[...groups.entries()].map(([k, acts]) => (
                <li key={k}>
                  <h2 className="sticky top-14 z-10 -mx-1 mb-3 bg-card/95 px-1 py-1 text-sm font-semibold backdrop-blur">
                    <Link href={`?day=${k}`} scroll={false} className="hover:text-primary">{fmtJalaliLong(dayKeyToDate(k), true)}</Link>
                    <span className="ms-2 text-xs font-normal text-muted-foreground"><Num>{acts.length.toLocaleString("fa-IR")}</Num> فعالیت</span>
                  </h2>
                  <ul className="grid gap-4 border-s ps-4 ms-4">
                    {acts.map((a) => <li key={a.id} className="-ms-[2.05rem]"><ActivityItem a={a} showMode={mode === "all"} /></li>)}
                  </ul>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState icon={ActivityIcon} title="فعالیتی در این بازه نیست" description="بازه را بزرگ‌تر کن یا فیلترها را بردار." />
          )}
          {days < 365 && groups.size ? (
            <div className="mt-6 text-center">
              <Link href={`?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v !== undefined)) as Record<string, string>, days: String(Math.min(365, days * 3)) }).toString()}`} scroll={false} className="text-sm text-primary hover:underline">
                نمایش فعالیت‌های قدیمی‌تر
              </Link>
            </div>
          ) : null}
        </CardContent>
      </Card>
      {dayPanel}
    </>
  );
}
