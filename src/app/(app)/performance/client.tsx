"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { CumulativeChart, Histogram, PnlBars, PnlHBars, type PnlDatum } from "@/components/charts";
import { JalaliPicker } from "@/components/jalali-picker";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const PERIODS = [
  { value: "week", label: "این هفته" },
  { value: "month", label: "این ماه" },
  { value: "3m", label: "۳ ماه" },
  { value: "all", label: "همه" },
  { value: "custom", label: "دلخواه" },
] as const;

export function PeriodPicker({ period, from, to }: { period: string; from?: string; to?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [f, setF] = useState(from ?? "");
  const [t, setT] = useState(to ?? "");
  const go = (p: string, extra: Record<string, string> = {}) => {
    const next = new URLSearchParams(sp.toString());
    next.set("period", p);
    next.delete("from"); next.delete("to");
    for (const [k, v] of Object.entries(extra)) if (v) next.set(k, v);
    start(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };
  return (
    <div className={cn("flex flex-wrap items-center gap-2", pending && "opacity-60")}>
      <div role="radiogroup" aria-label="بازه" className="inline-flex rounded-md border bg-muted p-0.5 text-xs">
        {PERIODS.map((p) => (
          <button key={p.value} type="button" role="radio" aria-checked={period === p.value} onClick={() => p.value === "custom" ? go("custom", { from: f, to: t }) : go(p.value)}
            className={cn("cursor-pointer rounded-[5px] px-3 py-1.5 font-medium", period === p.value ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {p.label}
          </button>
        ))}
      </div>
      {period === "custom" ? (
        <div className="flex items-center gap-2">
          <div className="w-36"><JalaliPicker label="از" value={f} onChange={(v) => { setF(v); go("custom", { from: v, to: t }); }} /></div>
          <span className="text-xs text-muted-foreground">تا</span>
          <div className="w-36"><JalaliPicker label="تا" value={t} onChange={(v) => { setT(v); go("custom", { from: f, to: v }); }} /></div>
        </div>
      ) : null}
    </div>
  );
}

export function PeriodCharts({ periodData, cumulative, rDist }: {
  periodData: { day: PnlDatum[]; week: PnlDatum[]; month: PnlDatum[] };
  cumulative: { label: string; value: number }[];
  rDist: { key: string; count: number; positive: boolean }[];
}) {
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <Card className="lg:col-span-2">
        <Tabs defaultValue={periodData.day.length > 40 ? "week" : "day"}>
          <CardHeader>
            <CardTitle>سود و زیان دوره‌ای</CardTitle>
            <TabsList>
              <TabsTrigger value="day">روزانه</TabsTrigger>
              <TabsTrigger value="week">هفتگی</TabsTrigger>
              <TabsTrigger value="month">ماهانه</TabsTrigger>
            </TabsList>
          </CardHeader>
          <CardContent>
            {(["day", "week", "month"] as const).map((k) => (
              <TabsContent key={k} value={k}><PnlBars data={periodData[k]} /></TabsContent>
            ))}
          </CardContent>
        </Tabs>
      </Card>
      <Card>
        <CardHeader><CardTitle>سود و زیان تجمعی</CardTitle></CardHeader>
        <CardContent><CumulativeChart data={cumulative} /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>توزیع R</CardTitle><span className="text-xs text-muted-foreground">فقط معاملات دارای حد ضرر</span></CardHeader>
        <CardContent><Histogram data={rDist} /></CardContent>
      </Card>
    </div>
  );
}

export function BreakdownCharts({ data }: { data: { symbols: PnlDatum[]; tags: PnlDatum[]; sources: PnlDatum[]; weekdays: PnlDatum[] } }) {
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>به تفکیک نماد</CardTitle><span className="text-xs text-muted-foreground">۱۰ بهترین و ۱۰ بدترین</span></CardHeader>
        <CardContent><PnlHBars data={data.symbols} /></CardContent>
      </Card>
      <div className="grid gap-4">
        <Card>
          <CardHeader><CardTitle>به تفکیک منبع</CardTitle><span className="text-xs text-muted-foreground">اسکنر، سیگنال، خبر، دستی</span></CardHeader>
          <CardContent><PnlHBars data={data.sources} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>به تفکیک روز هفته</CardTitle></CardHeader>
          <CardContent><PnlBars data={data.weekdays} height={180} label="سود و زیان روز هفته" /></CardContent>
        </Card>
      </div>
      <Card className="lg:col-span-2">
        <CardHeader><CardTitle>به تفکیک ستاپ</CardTitle></CardHeader>
        <CardContent><PnlHBars data={data.tags} /></CardContent>
      </Card>
    </div>
  );
}
