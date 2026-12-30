"use client";
import Link from "next/link";
import {useQuote} from "@/components/market-watch";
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

export function OrderForm({ initialSymbol,strategy,defaultMode, fees, limits, symbols, tagSuggestions }: {
  initialSymbol:string; strategy:boolean;
  defaultMode: "paper" | "live";
  fees: FeeRates;
  limits: { maxLossPerTradeToman: number; maxPositionPct: number };
  symbols: { symbol: string; companyName: string | null }[];
  tagSuggestions: string[];
}) {
  const router = useRouter();
  const [saving, startSave] = useTransition();
  const [tags, setTags] = useState<string[]>(strategy?["استراتژی دیده‌بان"]:[]);
  const [tagDraft, setTagDraft] = useState("");
  const [risk, setRisk] = useState<RiskResult | null>(null);
  const [checking, setChecking] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { mode: defaultMode, symbol: initialSymbol, companyName: "", side: "buy", qty: "", price: "", stop: "", target: "", source: strategy?"scanner":"manual", note: "" },
  });
  const { register, handleSubmit, setValue, formState: { errors } } = form;
  const values = useWatch({ control: form.control }) as FormValues;

  const market=useQuote(values.symbol);
  const [manual,setManual]=useState(false);
  const [message,notify]=useState("");
  useEffect(()=>{
   if(!manual)setValue("price",market?.last?String(market.last):"",{shouldValidate:!!market});
   if(market)setValue("companyName",market.name);
  },[market,manual,setValue]);
  const input = useMemo(() => toInput(values, tags), [values, tags]);
  const preview = useMemo(
    () => (input.qty > 0 && input.priceRial > 0 ? previewOrder({ side: input.side, qty: input.qty, priceRial: input.priceRial, stopRial: input.stopRial, targetRial: input.targetRial }, fees) : null),
    [input, fees],
  );

  // Server-side risk check (needs account value, today's loss and open position), debounced.
  const key = JSON.stringify(input);
  useEffect(() => {
    setRisk(null);setChecking(false);
    if (!input.symbol || !(input.qty > 0) || !(input.priceRial > 0)) { setRisk(null); return; }
    let active=true;setChecking(true);
    const id = setTimeout(() => {
      evaluateOrderAction(input).then(r=>{if(active)setRisk(r)}).catch(()=>{if(active)notify("کنترل ریسک ناموفق بود")}).finally(()=>{if(active)setChecking(false)});
    }, 350);
    return () => {active=false;clearTimeout(id)};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const addTag = (t: string) => {
    const v = t.trim();
    if (v && !tags.includes(v) && tags.length < 10) setTags([...tags, v]);
    setTagDraft("");
  };

  const onSymbol = (v: string) => {
    setManual(false);setValue("price","");setValue("companyName","");notify("");
    const hit = symbols.find((s) => s.symbol === v.trim());
    if (hit?.companyName) setValue("companyName", hit.companyName);
  };

  const submit = handleSubmit((v) => {
    startSave(async () => {
      notify(""); const res = await createOrderAction(toInput(v, tags)).catch(()=>({ok:false as const,error:"ارتباط قطع شد. قبل از تلاش مجدد سفارش‌ها را بررسی کن."}));
      if (!res.ok) { notify(res.error); return; }
      if (res.data?.verdict === "BLOCK") toast.warning("سفارش به‌عنوان «مسدود» در سابقه ثبت شد.");
      else toast.success("خرید انجام شد و به دارایی‌ها اضافه شد.");
      router.push(res.data?.verdict==="PASS"?"/":"/orders");
    });
  });

  const verdict = risk?.verdict;
  const isBuy = values.side === "buy";

  return (
    <><div className="flex gap-5 text-sm text-primary mb-4"><Link href="/market">همه نمادها</Link><Link href="/strategy">نمادهای فیلترشده</Link></div>
    <form onSubmit={submit} noValidate className="buy-ticket grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]" onChange={()=>notify("")}>
      <Card>
        <CardHeader><CardTitle>جزئیات سفارش</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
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
          <Field label="سقف خرید هر سهم (ریال)" htmlFor="price" error={errors.price?.message}>
            <Input id="price" inputMode="numeric" dir="ltr" className="text-end" placeholder="در انتظار قیمت بازار" aria-invalid={!!errors.price} {...register("price",{onChange:()=>setManual(true)})} />
          </Field>
          <div className="sm:col-span-2 rounded-lg bg-muted p-3 text-xs grid gap-2">
            <div className="h-5 truncate">{market?`${market.name} • ${market.state} • ${String(market.time).padStart(6,"0").match(/../g)?.join(":")}`:values.symbol?"در انتظار قیمت معتبر از بازار":"نماد را از دیده‌بان انتخاب کن"}</div>
            <div className="grid grid-cols-3 gap-2">{([["آخرین",market?.last],["تقاضا",market?.bid],["عرضه",market?.ask]] as const).map(([label,price])=><button className="rounded-md border bg-card py-2 cursor-pointer disabled:opacity-50" key={label} type="button" disabled={!price} onClick={()=>{setManual(label!=="آخرین");setValue("price",String(price),{shouldValidate:true});notify("")}}>{label} {price?.toLocaleString("fa-IR")||"—"}</button>)}</div>
            <p className="min-h-10">{manual?"سقف ثابت است. اگر آخرین قیمت بالاتر باشد خرید انجام نمی‌شود.":"قیمت خودکار است. برای تعیین سقف، عدد دلخواه را بنویس."} اجرای تمرینی با آخرین قیمت و بدون انتظار در صف است.</p>
          </div>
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
          <CardContent className="h-48 overflow-auto">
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
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Info className="size-4" aria-hidden />تعداد را وارد کن.</p>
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
          <CardContent className="h-44 overflow-auto">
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
              <p className="text-sm text-muted-foreground">نماد و تعداد را وارد کن تا سفارش با قوانین ریسک سنجیده شود.</p>
            )}
          </CardContent>
        </Card>

        <div role="status" className="h-12 overflow-auto text-sm text-loss">{message||(manual&&market&&input.priceRial<market.last?"سقف خرید از آخرین معامله کمتر است.":"")}</div>
        <Button type="submit" size="lg" disabled={saving||!market||checking||!risk} variant={verdict === "BLOCK" ? "outline" : "default"}>
          {saving ? "در حال ثبت…" : verdict === "BLOCK" ? "ثبت به‌عنوان مسدود (برای سابقه)" : "خرید تمرینی"}
        </Button>
      </div>
    </form></>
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
