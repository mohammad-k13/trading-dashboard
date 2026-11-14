"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, CheckCircle2, Info, ShieldCheck, ShieldX, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { createOrderAction, evaluateOrderAction, type OrderInput } from "@/app/actions";
import { Money, Num, Pnl } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { parseNumber } from "@/lib/digits";
import { fmtPct, fmtRatio } from "@/lib/format";
import { SOURCE_LABEL } from "@/lib/labels";
import { previewOrder, rialToToman, type FeeRates } from "@/lib/money";
import type { RiskResult } from "@/lib/risk";
import { cn } from "@/lib/utils";

const num = (msg: string, optional = false) =>
  z.string().refine((v) => (optional && v.trim() === "") || ((parseNumber(v) ?? 0) > 0 && Number.isInteger(parseNumber(v))), msg);

const schema = z.object({
  mode: z.enum(["paper", "live"]),
  symbol: z.string().trim().min(1, "نماد را وارد کن"),
  companyName: z.string(),
  side: z.enum(["buy", "sell"]),
  qty: num("تعداد باید عدد صحیح مثبت باشد"),
  price: num("قیمت (ریال) باید عدد صحیح مثبت باشد"),
  stop: num("حد ضرر نامعتبر است", true),
  target: num("حد سود نامعتبر است", true),
  source: z.enum(["scanner", "signal", "news", "manual"]),
  note: z.string(),
});
type FormValues = z.infer<typeof schema>;

function toInput(v: FormValues, tags: string[]): OrderInput {
  return {
    mode: v.mode,
    symbol: v.symbol.trim(),
    companyName: v.companyName.trim() || null,
    side: v.side,
    qty: parseNumber(v.qty) ?? 0,
    priceRial: parseNumber(v.price) ?? 0,
    stopRial: parseNumber(v.stop),
    targetRial: parseNumber(v.target),
    source: v.source,
    setupTags: tags,
    note: v.note.trim() || null,
  };
}

export function OrderForm({ defaultMode, fees, limits, symbols, tagSuggestions }: {
  defaultMode: "paper" | "live";
  fees: FeeRates;
  limits: { maxLossPerTradeToman: number; maxPositionPct: number };
  symbols: { symbol: string; companyName: string | null }[];
  tagSuggestions: string[];
}) {
  const router = useRouter();
  const [saving, startSave] = useTransition();
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [risk, setRisk] = useState<RiskResult | null>(null);
  const [checking, setChecking] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { mode: defaultMode, symbol: "", companyName: "", side: "buy", qty: "", price: "", stop: "", target: "", source: "scanner", note: "" },
  });
  const { register, handleSubmit, setValue, formState: { errors } } = form;
  const values = useWatch({ control: form.control }) as FormValues;

  const input = useMemo(() => toInput(values, tags), [values, tags]);
  const preview = useMemo(
    () => (input.qty > 0 && input.priceRial > 0 ? previewOrder({ side: input.side, qty: input.qty, priceRial: input.priceRial, stopRial: input.stopRial, targetRial: input.targetRial }, fees) : null),
    [input, fees],
  );

  // Server-side risk check (needs account value, today's loss and open position), debounced.
  const key = JSON.stringify(input);
  useEffect(() => {
    if (!input.symbol || !(input.qty > 0) || !(input.priceRial > 0)) { setRisk(null); return; }
    setChecking(true);
    const id = setTimeout(() => {
      evaluateOrderAction(input).then(setRisk).catch(() => setRisk(null)).finally(() => setChecking(false));
    }, 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const addTag = (t: string) => {
    const v = t.trim();
    if (v && !tags.includes(v) && tags.length < 10) setTags([...tags, v]);
    setTagDraft("");
  };

  const onSymbol = (v: string) => {
    const hit = symbols.find((s) => s.symbol === v.trim());
    if (hit?.companyName) setValue("companyName", hit.companyName);
  };

  const submit = handleSubmit((v) => {
    startSave(async () => {
      const res = await createOrderAction(toInput(v, tags));
      if (!res.ok) { toast.error(res.error); return; }
      if (res.data?.verdict === "BLOCK") toast.warning("سفارش به‌عنوان «مسدود» در سابقه ثبت شد.");
      else toast.success("سفارش ثبت شد.");
      router.push(`/orders?open=${res.data?.id}`);
    });
  });

  const verdict = risk?.verdict;
  const isBuy = values.side === "buy";

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <Card>
        <CardHeader><CardTitle>جزئیات سفارش</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="حالت" htmlFor="mode">
            <Select id="mode" {...register("mode")}>
              <option value="paper">آزمایشی (پول دمو)</option>
              <option value="live">واقعی (پول واقعی)</option>
            </Select>
          </Field>
          <Field label="جهت" htmlFor="side">
            <div className="grid grid-cols-2 gap-1 rounded-md border bg-muted p-1" role="radiogroup" aria-label="جهت سفارش">
              {(["buy", "sell"] as const).map((s) => (
                <button key={s} type="button" role="radio" aria-checked={values.side === s} onClick={() => setValue("side", s)}
                  className={cn("cursor-pointer rounded-[5px] py-1.5 text-sm font-medium", values.side === s ? (s === "buy" ? "bg-profit text-white" : "bg-loss text-white") : "text-muted-foreground")}>
                  {s === "buy" ? "خرید" : "فروش"}
                </button>
              ))}
            </div>
          </Field>
          <Field label="نماد" htmlFor="symbol" error={errors.symbol?.message}>
            <Input id="symbol" list="symbols" autoComplete="off" placeholder="مثلاً فولاد" aria-invalid={!!errors.symbol} {...register("symbol", { onChange: (e) => onSymbol(e.target.value) })} />
            <datalist id="symbols">{symbols.map((s) => <option key={s.symbol} value={s.symbol}>{s.companyName}</option>)}</datalist>
          </Field>
          <Field label="نام شرکت" htmlFor="companyName">
            <Input id="companyName" placeholder="اختیاری" {...register("companyName")} />
          </Field>
          <Field label="تعداد سهم" htmlFor="qty" error={errors.qty?.message}>
            <Input id="qty" inputMode="numeric" dir="ltr" className="text-end" placeholder="۱۰۰٬۰۰۰" aria-invalid={!!errors.qty} {...register("qty")} />
          </Field>
          <Field label="قیمت (ریال)" htmlFor="price" error={errors.price?.message}>
            <Input id="price" inputMode="numeric" dir="ltr" className="text-end" placeholder="۵٬۴۸۰" aria-invalid={!!errors.price} {...register("price")} />
          </Field>
          {isBuy ? (
            <>
              <Field label="حد ضرر (ریال)" htmlFor="stop" error={errors.stop?.message} hint="بدون حد ضرر، سفارش خرید مسدود می‌شود.">
                <Input id="stop" inputMode="numeric" dir="ltr" className="text-end" aria-invalid={!!errors.stop} {...register("stop")} />
              </Field>
              <Field label="حد سود (ریال)" htmlFor="target" error={errors.target?.message}>
                <Input id="target" inputMode="numeric" dir="ltr" className="text-end" aria-invalid={!!errors.target} {...register("target")} />
              </Field>
            </>
          ) : null}
          <Field label="منبع" htmlFor="source">
            <Select id="source" {...register("source")}>
              {Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="تگ ستاپ" htmlFor="tags" hint="Enter برای افزودن">
            <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-md border border-input bg-card px-2 py-1.5">
              {tags.map((t) => (
                <Badge key={t} variant="accent">{t}<button type="button" aria-label={`حذف ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))} className="cursor-pointer"><X /></button></Badge>
              ))}
              <input id="tags" list="tag-suggestions" value={tagDraft} onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(tagDraft); } }}
                onBlur={() => tagDraft && addTag(tagDraft)} className="min-w-24 flex-1 bg-transparent text-sm outline-none" placeholder={tags.length ? "" : "شکست مقاومت، پولبک…"} />
              <datalist id="tag-suggestions">{tagSuggestions.filter((t) => !tags.includes(t)).map((t) => <option key={t} value={t} />)}</datalist>
            </div>
          </Field>
          <Field label="یادداشت" htmlFor="note" className="sm:col-span-2">
            <Textarea id="note" rows={3} placeholder="چرا این معامله؟ دلیل ورود، شرایط خروج…" {...register("note")} />
          </Field>
        </CardContent>
      </Card>

      <div className="grid content-start gap-4 lg:sticky lg:top-20">
        <Card>
          <CardHeader><CardTitle>پیش‌نمایش</CardTitle><span className="text-xs text-muted-foreground">بعد از کارمزد</span></CardHeader>
          <CardContent>
            {preview ? (
              <dl className="grid gap-2.5 text-sm">
                <Row label={isBuy ? "هزینه‌ی کل با کارمزد" : "دریافتی خالص"}><Money toman={rialToToman(preview.netRial)} compact={false} /></Row>
                <Row label="کارمزد"><Money toman={rialToToman(preview.feeRial)} compact={false} /></Row>
                {isBuy ? (
                  <>
                    <Row label="ضرر در حد ضرر">{preview.lossAtStopRial !== null ? <Pnl toman={-rialToToman(preview.lossAtStopRial)} /> : <span className="text-muted-foreground">—</span>}</Row>
                    <Row label="سود در حد سود">{preview.gainAtTargetRial !== null ? <Pnl toman={rialToToman(preview.gainAtTargetRial)} /> : <span className="text-muted-foreground">—</span>}</Row>
                    <Row label="نسبت سود به ریسک"><Num className={cn("font-semibold", preview.rr !== null && preview.rr < 1.5 && "text-warn")}>{preview.rr !== null ? `${fmtRatio(preview.rr)} : ۱` : "—"}</Num></Row>
                    <Row label="درصد سرمایه در ریسک"><Num>{risk?.riskPctOfCapital != null ? fmtPct(risk.riskPctOfCapital, { digits: 2 }) : "—"}</Num></Row>
                    <Row label="سقف ضرر هر معامله"><Money toman={limits.maxLossPerTradeToman} /></Row>
                  </>
                ) : null}
              </dl>
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Info className="size-4" aria-hidden />تعداد و قیمت را وارد کن.</p>
            )}
          </CardContent>
        </Card>

        <Card className={cn(verdict === "PASS" && "border-profit/50", verdict === "BLOCK" && "border-loss/50")}>
          <CardHeader>
            <CardTitle>مدیر ریسک</CardTitle>
            {verdict ? (
              <Badge variant={verdict === "PASS" ? "profit" : "loss"} className="text-sm">
                {verdict === "PASS" ? <ShieldCheck /> : <ShieldX />}{verdict}
              </Badge>
            ) : checking ? <span className="text-xs text-muted-foreground">در حال بررسی…</span> : null}
          </CardHeader>
          <CardContent>
            {risk ? (
              <ul className="grid gap-2 text-sm" aria-live="polite">
                {risk.reasons.map((r, i) => (
                  <li key={i} className="flex items-start gap-2">
                    {r.level === "block" ? <ShieldX className="mt-0.5 size-4 shrink-0 text-loss" aria-label="مسدود" /> : r.level === "warn" ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-label="هشدار" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-profit" aria-label="قبول" />}
                    <span>{r.message}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">نماد، تعداد و قیمت را وارد کن تا سفارش با قوانین ریسک سنجیده شود.</p>
            )}
          </CardContent>
        </Card>

        <Button type="submit" size="lg" disabled={saving} variant={verdict === "BLOCK" ? "outline" : "default"}>
          {saving ? "در حال ثبت…" : verdict === "BLOCK" ? "ثبت به‌عنوان مسدود (برای سابقه)" : "ثبت سفارش"}
        </Button>
      </div>
    </form>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
