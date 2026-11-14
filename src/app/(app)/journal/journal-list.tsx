"use client";
import { Star } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { saveJournalAction } from "@/app/actions";
import { Num, Pnl } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Textarea } from "@/components/ui/input";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { MISTAKES, type Emotion, type Mistake } from "@/lib/db/schema";
import { fmtPrice } from "@/lib/format";
import { fmtJalali } from "@/lib/jalali";
import { EMOTION_LABEL, EXIT_LABEL, MISTAKE_LABEL, MODE_LABEL } from "@/lib/labels";
import type { TradeRow } from "@/lib/queries";
import { cn } from "@/lib/utils";

type Filter = "all" | "todo" | "mistakes";

export function JournalList({ trades, showMode }: { trades: TradeRow[]; showMode: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<TradeRow | null>(null);
  const list = useMemo(() => trades.filter((t) => filter === "all" || (filter === "todo" ? !t.journal : (t.journal?.mistakes.length ?? 0) > 0)), [trades, filter]);
  const todo = trades.filter((t) => !t.journal).length;

  return (
    <>
      <div className="mb-4 inline-flex rounded-md border bg-muted p-0.5 text-xs" role="radiogroup" aria-label="فیلتر ژورنال">
        {([["all", "همه"], ["todo", `بدون ژورنال (${todo.toLocaleString("fa-IR")})`], ["mistakes", "دارای اشتباه"]] as const).map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={filter === k} onClick={() => setFilter(k)} className={cn("cursor-pointer rounded-[5px] px-3 py-1.5 font-medium", filter === k ? "bg-card shadow-sm" : "text-muted-foreground")}>{l}</button>
        ))}
      </div>
      <Card className="divide-y">
        {list.map((t) => (
          <button key={t.id} type="button" onClick={() => setEditing(t)} className="flex w-full cursor-pointer flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-start hover:bg-muted/50">
            <div className="min-w-28">
              <p className="font-semibold">{t.symbol} {showMode ? <Badge variant={t.mode === "live" ? "loss" : "default"}>{MODE_LABEL[t.mode]}</Badge> : null}</p>
              <p className="text-xs text-muted-foreground"><Num>{fmtJalali(t.closedAt)}</Num>، {EXIT_LABEL[t.exitReason]}</p>
            </div>
            <div className="min-w-36"><Pnl toman={t.pnlToman} r={t.rMultiple} /></div>
            <div className="flex flex-1 flex-wrap gap-1">
              {t.journal ? (
                <>
                  {t.journal.emotion ? <Badge variant="accent">{EMOTION_LABEL[t.journal.emotion]}</Badge> : null}
                  {t.journal.mistakes.map((m) => <Badge key={m} variant="loss">{MISTAKE_LABEL[m as Mistake] ?? m}</Badge>)}
                  {t.followedPlan === false ? <Badge variant="warn">خارج از برنامه</Badge> : null}
                </>
              ) : <Badge variant="outline">ژورنال ننوشتی</Badge>}
            </div>
            <Stars value={t.journal?.rating ?? 0} />
          </button>
        ))}
        {!list.length ? <p className="px-5 py-8 text-center text-sm text-muted-foreground">موردی با این فیلتر نیست.</p> : null}
      </Card>
      <JournalEditor trade={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <span className="flex gap-0.5" aria-label={`نمره ${value} از ۵`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} aria-hidden className={cn("size-3.5", i <= value ? "fill-warn text-warn" : "text-muted-foreground/40")} />)}
    </span>
  );
}

function JournalEditor({ trade, onClose }: { trade: TradeRow | null; onClose: () => void }) {
  return (
    <Sheet open={trade !== null} onOpenChange={(v) => !v && onClose()}>
      {trade ? (
        <SheetContent title={`ژورنال ${trade.symbol}`} description={`${fmtJalali(trade.openedAt)} تا ${fmtJalali(trade.closedAt)}`}>
          <EditorForm key={trade.id} trade={trade} onDone={onClose} />
        </SheetContent>
      ) : null}
    </Sheet>
  );
}

function EditorForm({ trade, onDone }: { trade: TradeRow; onDone: () => void }) {
  const [emotion, setEmotion] = useState<Emotion | null>(trade.journal?.emotion ?? null);
  const [mistakes, setMistakes] = useState<Mistake[]>((trade.journal?.mistakes ?? []) as Mistake[]);
  const [lesson, setLesson] = useState(trade.journal?.lesson ?? "");
  const [rating, setRating] = useState<number | null>(trade.journal?.rating ?? null);
  const [followed, setFollowed] = useState<boolean | null>(trade.followedPlan);
  const [pending, start] = useTransition();

  const save = () => start(async () => {
    const r = await saveJournalAction({ tradeId: trade.id, emotion, mistakes, lesson: lesson || null, rating, followedPlan: followed });
    if (r.ok) { toast.success(r.message ?? "ذخیره شد"); onDone(); } else toast.error(r.error);
  });

  return (
    <div className="grid gap-5 text-sm">
      <div className="grid grid-cols-3 gap-3 rounded-md bg-muted/60 p-3">
        <div><p className="text-xs text-muted-foreground">نتیجه</p><Pnl toman={trade.pnlToman} /></div>
        <div><p className="text-xs text-muted-foreground">ورود / خروج</p><Num>{fmtPrice(trade.entryAvgRial)} → {fmtPrice(trade.exitAvgRial)}</Num></div>
        <div><p className="text-xs text-muted-foreground">R</p><Pnl r={trade.rMultiple} icon={false} /></div>
      </div>

      <fieldset>
        <legend className="mb-2 font-medium">طبق برنامه بود؟</legend>
        <div className="flex gap-2">
          {([[true, "بله"], [false, "نه"], [null, "نامشخص"]] as const).map(([v, l]) => (
            <button key={String(v)} type="button" aria-pressed={followed === v} onClick={() => setFollowed(v)} className={cn("cursor-pointer rounded-md border px-3 py-1.5", followed === v ? "border-primary bg-accent text-accent-foreground" : "hover:bg-muted")}>{l}</button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 font-medium">احساس غالب</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(EMOTION_LABEL) as Emotion[]).map((e) => (
            <button key={e} type="button" aria-pressed={emotion === e} onClick={() => setEmotion(emotion === e ? null : e)} className={cn("cursor-pointer rounded-full border px-3 py-1", emotion === e ? "border-primary bg-accent text-accent-foreground" : "hover:bg-muted")}>{EMOTION_LABEL[e]}</button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 font-medium">اشتباه‌ها</legend>
        <div className="flex flex-wrap gap-2">
          {MISTAKES.map((m) => {
            const on = mistakes.includes(m);
            return (
              <button key={m} type="button" aria-pressed={on} onClick={() => setMistakes(on ? mistakes.filter((x) => x !== m) : [...mistakes, m])} className={cn("cursor-pointer rounded-full border px-3 py-1", on ? "border-loss bg-loss-soft text-loss" : "hover:bg-muted")}>{MISTAKE_LABEL[m]}</button>
            );
          })}
        </div>
      </fieldset>

      <Field label="درس این معامله" htmlFor="lesson">
        <Textarea id="lesson" rows={4} value={lesson} onChange={(e) => setLesson(e.target.value)} placeholder="دفعه‌ی بعد چه کار متفاوتی می‌کنی؟" />
      </Field>

      <fieldset>
        <legend className="mb-2 font-medium">نمره‌ی اجرای خودت</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((i) => (
            <button key={i} type="button" onClick={() => setRating(rating === i ? null : i)} aria-label={`${i} از ۵`} aria-pressed={rating === i} className="cursor-pointer p-1">
              <Star className={cn("size-6", rating !== null && i <= rating ? "fill-warn text-warn" : "text-muted-foreground/40")} />
            </button>
          ))}
        </div>
      </fieldset>

      <Button onClick={save} disabled={pending}>{pending ? "در حال ذخیره…" : "ذخیره‌ی ژورنال"}</Button>
    </div>
  );
}
