"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { fmtMoney, toFaDigits } from "@/lib/format";
import { JALALI_MONTHS, WEEKDAYS } from "@/lib/jalali";
import { ACTIVITY_LABEL } from "@/lib/labels";
import { useCurrency } from "@/components/money";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { ActivityType } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

export type HeatCell = { key: string; pnl: number; trades: number };

function level(pnl: number, max: number) {
  if (pnl === 0 || max === 0) return 0;
  const r = Math.abs(pnl) / max;
  return r > 0.66 ? 4 : r > 0.33 ? 3 : r > 0.12 ? 2 : 1;
}
const PROFIT = ["", "bg-profit/20", "bg-profit/40", "bg-profit/65", "bg-profit"];
const LOSS = ["", "bg-loss/20", "bg-loss/40", "bg-loss/65", "bg-loss"];

/** GitHub-style calendar: columns are weeks (Saturday first), newest on the left (RTL). */
export function Heatmap({ cells }: { cells: HeatCell[] }) {
  const router = useRouter();
  const currency = useCurrency();
  const scroller = useRef<HTMLDivElement>(null);
  // Newest week is at the far (left) end in RTL: start scrolled there on narrow screens.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = -el.scrollWidth;
  }, []);
  const max = Math.max(0, ...cells.map((c) => Math.abs(c.pnl)));
  const weeks: HeatCell[][] = [];
  cells.forEach((c, i) => { if (i % 7 === 0) weeks.push([]); weeks.at(-1)!.push(c); });
  return (
    <div ref={scroller} className="overflow-x-auto pb-1">
      <div className="flex w-max gap-[3px]">
        <div className="me-1 grid grid-rows-7 gap-[3px] text-[10px] text-muted-foreground">
          {WEEKDAYS.map((w, i) => <span key={w} className="h-3 leading-3">{i % 2 === 0 ? w.slice(0, 1) : ""}</span>)}
        </div>
        {weeks.map((w, wi) => {
          const firstOfMonth = w.find((c) => c.key.endsWith("-01"));
          return (
            <div key={wi} className="relative grid grid-rows-7 gap-[3px] pt-4">
              {firstOfMonth ? <span className="absolute top-0 start-0 text-[10px] whitespace-nowrap text-muted-foreground">{JALALI_MONTHS[Number(firstOfMonth.key.slice(5, 7)) - 1]}</span> : null}
              {w.map((c) => {
                const lv = level(c.pnl, max);
                const label = `${toFaDigits(c.key.replace(/-/g, "/"))}: ${c.trades ? `${toFaDigits(c.trades)} معامله، ${fmtMoney(c.pnl, { currency, signed: true })}` : "بدون معامله"}`;
                return (
                  <button
                    key={c.key}
                    type="button"
                    title={label}
                    aria-label={label}
                    onClick={() => router.push(`?day=${c.key}`, { scroll: false })}
                    className={cn("size-3 rounded-[3px] cursor-pointer ring-inset hover:ring-1 hover:ring-foreground/50", lv === 0 ? (c.trades ? "bg-muted-foreground/30" : "bg-muted") : c.pnl > 0 ? PROFIT[lv] : LOSS[lv])}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span>ضرر</span>
        {[4, 3, 2, 1].map((l) => <span key={`l${l}`} className={cn("size-3 rounded-[3px]", LOSS[l])} />)}
        <span className="size-3 rounded-[3px] bg-muted" />
        {[1, 2, 3, 4].map((l) => <span key={`p${l}`} className={cn("size-3 rounded-[3px]", PROFIT[l])} />)}
        <span>سود</span>
      </div>
    </div>
  );
}

export function DaySheet({ title, children }: { title: string; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const close = () => {
    const next = new URLSearchParams(sp.toString());
    next.delete("day");
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  };
  return (
    <Sheet open onOpenChange={(v) => !v && close()}>
      <SheetContent title={title} description="جزئیات روز">{children}</SheetContent>
    </Sheet>
  );
}

export function ActivityFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const types = (sp.get("type") ?? "").split(",").filter(Boolean);
  const toggle = (t: string) => {
    const nextTypes = types.includes(t) ? types.filter((x) => x !== t) : [...types, t];
    const next = new URLSearchParams(sp.toString());
    if (nextTypes.length) next.set("type", nextTypes.join(",")); else next.delete("type");
    next.delete("day");
    start(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };
  return (
    <div className={cn("mb-4 flex flex-wrap gap-1.5", pending && "opacity-60")} role="group" aria-label="فیلتر نوع فعالیت">
      {(Object.keys(ACTIVITY_LABEL) as ActivityType[]).map((t) => (
        <button key={t} type="button" aria-pressed={types.includes(t)} onClick={() => toggle(t)}
          className={cn("cursor-pointer rounded-full border px-3 py-1 text-xs", types.includes(t) ? "border-primary bg-accent text-accent-foreground" : "bg-card text-muted-foreground hover:bg-muted")}>
          {ACTIVITY_LABEL[t]}
        </button>
      ))}
    </div>
  );
}
