"use client";
import * as Popover from "@radix-ui/react-popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { toFaDigits } from "@/lib/digits";
import { JALALI_MONTHS, fromJalali, jalaaliMonthLength, parseJalali, tehranParts } from "@/lib/jalali";
import { cn } from "@/lib/utils";

const pad = (n: number) => String(n).padStart(2, "0");
const WEEK_SHORT = ["ش", "ی", "د", "س", "چ", "پ", "ج"];

/** Value is "1405-08-23" (Latin digits) or "". Typing ۱۴۰۵/۰۸/۲۳ or 1405/8/23 also works. */
export function JalaliPicker({ value, onChange, label, id }: { value: string; onChange: (v: string) => void; label: string; id?: string }) {
  const parsed = value ? parseJalali(value.replace(/-/g, "/")) : null;
  const base = tehranParts(parsed ?? new Date());
  const [view, setView] = useState({ jy: base.jy, jm: base.jm });
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value ? toFaDigits(value.replace(/-/g, "/")) : "");

  const firstWeekday = tehranParts(fromJalali(view.jy, view.jm, 1, 12)).weekday;
  const len = jalaaliMonthLength(view.jy, view.jm);
  const cells = [...Array(firstWeekday).fill(null), ...Array.from({ length: len }, (_, i) => i + 1)];
  const today = tehranParts(new Date());
  const sel = parsed ? tehranParts(parsed) : null;

  const pick = (d: number) => {
    const v = `${view.jy}-${pad(view.jm)}-${pad(d)}`;
    onChange(v);
    setText(toFaDigits(v.replace(/-/g, "/")));
    setOpen(false);
  };
  const move = (delta: number) => {
    let m = view.jm + delta, y = view.jy;
    if (m < 1) { m = 12; y--; }
    if (m > 12) { m = 1; y++; }
    setView({ jy: y, jm: m });
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div className="flex h-10 items-center rounded-md border border-input bg-card">
        <input
          id={id}
          aria-label={label}
          value={text}
          placeholder="۱۴۰۵/۰۱/۰۱"
          dir="ltr"
          className="num h-full w-full min-w-0 bg-transparent px-3 text-end text-sm outline-none"
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (!text.trim()) { onChange(""); return; }
            const d = parseJalali(text);
            if (d) {
              const p = tehranParts(d);
              const v = `${p.jy}-${pad(p.jm)}-${pad(p.jd)}`;
              onChange(v);
              setText(toFaDigits(v.replace(/-/g, "/")));
              setView({ jy: p.jy, jm: p.jm });
            } else setText(value ? toFaDigits(value.replace(/-/g, "/")) : "");
          }}
        />
        <Popover.Trigger className="grid h-full place-items-center px-2.5 text-muted-foreground hover:text-foreground cursor-pointer" aria-label={`انتخاب ${label}`}>
          <CalendarDays className="size-4" />
        </Popover.Trigger>
      </div>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} className="z-50 w-72 rounded-lg border bg-card p-3 shadow-lg" dir="rtl">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => move(-1)} className="rounded p-1 hover:bg-muted cursor-pointer" aria-label="ماه قبل"><ChevronRight className="size-4" /></button>
            <span className="text-sm font-semibold">{JALALI_MONTHS[view.jm - 1]} {toFaDigits(view.jy)}</span>
            <button type="button" onClick={() => move(1)} className="rounded p-1 hover:bg-muted cursor-pointer" aria-label="ماه بعد"><ChevronLeft className="size-4" /></button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {WEEK_SHORT.map((w) => <span key={w} className="py-1 text-muted-foreground">{w}</span>)}
            {cells.map((d, i) =>
              d === null ? <span key={`e${i}`} /> : (
                <button
                  key={d}
                  type="button"
                  onClick={() => pick(d)}
                  className={cn(
                    "num rounded-md py-1.5 hover:bg-muted cursor-pointer",
                    sel && sel.jy === view.jy && sel.jm === view.jm && sel.jd === d && "bg-primary text-primary-foreground hover:bg-primary",
                    today.jy === view.jy && today.jm === view.jm && today.jd === d && "ring-1 ring-primary",
                  )}
                >
                  {toFaDigits(d)}
                </button>
              ),
            )}
          </div>
          <div className="mt-2 flex justify-between text-xs">
            <button type="button" className="text-primary hover:underline cursor-pointer" onClick={() => { setView({ jy: today.jy, jm: today.jm }); }}>امروز</button>
            <button type="button" className="text-muted-foreground hover:underline cursor-pointer" onClick={() => { onChange(""); setText(""); setOpen(false); }}>پاک کردن</button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
