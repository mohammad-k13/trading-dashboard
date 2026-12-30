"use client";
import {useQuote} from "@/components/market-watch";
import { AlertTriangle, CheckCircle2, ShieldX } from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { cancelOrderAction, closeTradeAction, fillOrderAction, getOrderDetailAction, markSentAction, updateNoteAction } from "@/app/actions";
import { Money, Num, Pnl } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, Sheet, SheetContent } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { parseNumber } from "@/lib/digits";
import { fmtPrice, fmtRatio } from "@/lib/format";
import { fmtJalaliDateTime } from "@/lib/jalali";
import { EXIT_LABEL, MODE_LABEL, SIDE_LABEL, SOURCE_LABEL, STATUS_LABEL } from "@/lib/labels";
import type { OrderDetail } from "@/lib/queries";
import { STATUS_VARIANT } from "./orders-view";

export function OrderDrawer({ id, onClose }: { id: number | null; onClose: () => void }) {
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const [dialog, setDialog] = useState<"fill" | "close" | null>(null);

  const load = useCallback(async (oid: number) => {
    setLoading(true);
    const d = await getOrderDetailAction(oid);
    setDetail(d);
    setNote(d?.order.note ?? "");
    setLoading(false);
  }, []);

  useEffect(() => {
    if (id !== null) load(id);
    else setDetail(null);
  }, [id, load]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.message ?? "انجام شد");
      else toast.error(r.error ?? "خطا");
      if (id !== null) await load(id);
    });

  const o = detail?.order;
  const canFill = o && o.side==="buy" && o.mode==="paper" && ["draft", "approved", "sent", "partially_filled"].includes(o.status);
  const canCancel = o && ["draft", "blocked", "approved", "sent"].includes(o.status);
  const canClose = o && o.side === "buy" && (detail?.openQty ?? 0) > 0;

  return (
    <Sheet open={id !== null} onOpenChange={(v) => !v && onClose()}>
      <SheetContent title={o ? `${SIDE_LABEL[o.side]} ${o.symbol}` : "جزئیات سفارش"} description={o ? `سفارش #${o.id.toLocaleString("fa-IR")}، ${MODE_LABEL[o.mode]}` : undefined}>
        {loading && !detail ? (
          <div className="grid gap-3"><Skeleton className="h-20" /><Skeleton className="h-32" /><Skeleton className="h-24" /></div>
        ) : o && detail ? (
          <div className="grid gap-5 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge variant={STATUS_VARIANT[o.status]}>{STATUS_LABEL[o.status]}</Badge>
              {o.riskVerdict ? <Badge variant={o.riskVerdict === "PASS" ? "profit" : "loss"}>ریسک: {o.riskVerdict}</Badge> : null}
              <Badge variant="outline">{SOURCE_LABEL[o.source]}</Badge>
              {o.setupTags.map((t) => <Badge key={t} variant="accent">{t}</Badge>)}
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
              <Item label="شرکت">{o.companyName ?? "—"}</Item>
              <Item label="زمان ثبت"><Num>{fmtJalaliDateTime(o.createdAt)}</Num></Item>
              <Item label="تعداد"><Num>{o.qty.toLocaleString("fa-IR")}</Num></Item>
              <Item label="قیمت (ریال)"><Num>{fmtPrice(o.priceRial)}</Num></Item>
              <Item label="حد ضرر"><Num>{fmtPrice(o.stopRial)}</Num></Item>
              <Item label="حد سود"><Num>{fmtPrice(o.targetRial)}</Num></Item>
              <Item label="ریسک برنامه">{o.plannedRiskToman !== null ? <Money toman={o.plannedRiskToman} /> : "—"}</Item>
              <Item label="سود برنامه">{o.plannedRewardToman !== null ? <Money toman={o.plannedRewardToman} /> : "—"}</Item>
              <Item label="R:R برنامه"><Num>{fmtRatio(o.rrPlanned)}</Num></Item>
              <Item label="اجراشده / باز"><Num>{detail.filledQty.toLocaleString("fa-IR")} / {detail.openQty.toLocaleString("fa-IR")}</Num></Item>
            </dl>

            {o.riskReasons.length ? (
              <section>
                <h3 className="mb-2 font-semibold">دلایل مدیر ریسک</h3>
                <ul className="grid gap-1.5">
                  {o.riskReasons.map((r, i) => (
                    <li key={i} className="flex items-start gap-2">
                      {r.level === "block" ? <ShieldX className="mt-0.5 size-4 shrink-0 text-loss" aria-label="مسدود" /> : r.level === "warn" ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-label="هشدار" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-profit" aria-label="قبول" />}
                      {r.message}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section>
              <h3 className="mb-2 font-semibold">اجراها</h3>
              {detail.fills.length ? (
                <ul className="divide-y rounded-md border">
                  {detail.fills.map((f) => (
                    <li key={f.id} className="flex justify-between gap-3 px-3 py-2">
                      <Num className="text-xs text-muted-foreground">{fmtJalaliDateTime(f.filledAt)}</Num>
                      <span><Num>{f.qty.toLocaleString("fa-IR")} × {fmtPrice(f.priceRial)}</Num> <span className="text-xs text-muted-foreground">کارمزد <Money toman={f.feeToman} /></span></span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-muted-foreground">هنوز اجرا نشده.</p>}
            </section>

            {detail.trades.length ? (
              <section>
                <h3 className="mb-2 font-semibold">معاملات بسته‌شده از این سفارش</h3>
                <ul className="divide-y rounded-md border">
                  {detail.trades.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="text-xs text-muted-foreground"><Num>{fmtJalaliDateTime(t.closedAt)}</Num>، {EXIT_LABEL[t.exitReason]}</span>
                      <Pnl toman={t.pnlToman} r={t.rMultiple} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section>
              <Field label="یادداشت" htmlFor="order-note">
                <Textarea id="order-note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
              </Field>
              <Button variant="outline" size="sm" className="mt-2" disabled={pending || note === (o.note ?? "")} onClick={() => run(() => updateNoteAction(o.id, note))}>ذخیره‌ی یادداشت</Button>
            </section>

            <div className="flex flex-wrap gap-2 border-t pt-4">
              {canFill ? <Button onClick={() => setDialog("fill")} disabled={pending}>ثبت اجرا</Button> : null}
              {canClose ? <Button onClick={() => setDialog("close")} disabled={pending} data-testid="close-trade">فروش بخشی یا کل سهم</Button> : null}
              {o.status === "approved" || o.status === "draft" ? <Button variant="outline" onClick={() => run(() => markSentAction(o.id))} disabled={pending}>ارسال‌شده به کارگزار</Button> : null}
              {canCancel ? <Button variant="ghost" className="text-loss" onClick={() => run(() => cancelOrderAction(o.id))} disabled={pending}>لغو سفارش</Button> : null}
            </div>

            <FillDialog open={dialog === "fill"} onOpenChange={(v) => setDialog(v ? "fill" : null)} remaining={o.qty - detail.filledQty} price={o.priceRial}
              onSubmit={(qty, price) => run(async () => { const r = await fillOrderAction({ orderId: o.id, qty, priceRial: price }); if (r.ok) setDialog(null); return r; })} pending={pending} />
            <CloseDialog symbol={o.mode==="paper"?o.symbol:""} open={dialog === "close"} onOpenChange={(v) => setDialog(v ? "close" : null)} openQty={detail.openQty} stop={o.stopRial} target={o.targetRial}
              onSubmit={(v) => run(async () => { const r = await closeTradeAction({ orderId: o.id, ...v }); if (r.ok) setDialog(null); return r; })} pending={pending} />
          </div>
        ) : (
          <p className="text-muted-foreground">سفارش پیدا نشد.</p>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium">{children}</dd>
    </div>
  );
}

function FillDialog({ open, onOpenChange, remaining, price, onSubmit, pending }: { open: boolean; onOpenChange: (v: boolean) => void; remaining: number; price: number; onSubmit: (qty: number, price: number) => void; pending: boolean }) {
  const [qty, setQty] = useState(String(remaining));
  const [px, setPx] = useState(String(price));
  useEffect(() => { if (open) { setQty(String(remaining)); setPx(String(price)); } }, [open, remaining, price]);
  const q = parseNumber(qty), p = parseNumber(px);
  const valid = q !== null && p !== null && q > 0 && p > 0 && q <= remaining && Number.isInteger(q);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="ثبت اجرا" description={`باقی‌مانده: ${remaining.toLocaleString("fa-IR")} سهم`}>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (valid) onSubmit(q, p); }}>
          <Field label="تعداد اجراشده" htmlFor="fill-qty"><Input id="fill-qty" inputMode="numeric" dir="ltr" className="text-end" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Field label="قیمت اجرا (ریال)" htmlFor="fill-price"><Input id="fill-price" inputMode="numeric" dir="ltr" className="text-end" value={px} onChange={(e) => setPx(e.target.value)} /></Field>
          <Button type="submit" disabled={!valid || pending}>ثبت اجرا</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CloseDialog({ symbol,open, onOpenChange, openQty, stop, target, onSubmit, pending }: {
  symbol:string;open: boolean; onOpenChange: (v: boolean) => void; openQty: number; stop: number | null; target: number | null; pending: boolean;
  onSubmit: (v: { qty: number; exitPriceRial: number; exitReason: "stop" | "target" | "manual" | "time" | "other"; followedPlan: boolean }) => void;
}) {
  const [qty, setQty] = useState(String(openQty));
  const [px, setPx] = useState("");
  const [reason, setReason] = useState<"stop" | "target" | "manual" | "time" | "other">("manual");
  const [followed, setFollowed] = useState(true);
  useEffect(() => { if (open) { setQty(String(openQty)); setPx(""); setReason("manual"); setFollowed(true); } }, [open, openQty]);
  const market=useQuote(open?symbol:"");
  useEffect(()=>{if(symbol)setPx(market?.last?String(market.last):"")},[symbol,market]);
  const q = parseNumber(qty), p = parseNumber(px);
  const valid = q !== null && p !== null && q > 0 && p > 0 && q <= openQty && Number.isInteger(q);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="بستن معامله" description={`موجودی باز: ${openQty.toLocaleString("fa-IR")} سهم`}>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (valid) onSubmit({ qty: q, exitPriceRial: p, exitReason: reason, followedPlan: followed }); }}>
          <Field label="تعداد فروش" htmlFor="close-qty"><Input id="close-qty" inputMode="numeric" dir="ltr" className="text-end" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Field label="قیمت خروج (ریال)" htmlFor="close-price"><Input readOnly={!!symbol} placeholder="دریافت قیمت TSETMC" id="close-price" inputMode="numeric" dir="ltr" className="text-end" value={px} onChange={(e) => setPx(e.target.value)} autoFocus /></Field>
          <div className="flex flex-wrap gap-2 text-xs">
            {stop ? <Button type="button" variant="outline" size="sm" onClick={() => { if(!symbol)setPx(String(stop)); setReason("stop"); }}>حد ضرر <Num>{fmtPrice(stop)}</Num></Button> : null}
            {target ? <Button type="button" variant="outline" size="sm" onClick={() => { if(!symbol)setPx(String(target)); setReason("target"); }}>حد سود <Num>{fmtPrice(target)}</Num></Button> : null}
          </div>
          <Field label="دلیل خروج" htmlFor="close-reason">
            <Select id="close-reason" value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
              {Object.entries(EXIT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={followed} onChange={(e) => setFollowed(e.target.checked)} className="size-4 accent-[var(--primary)]" />
            طبق برنامه خارج شدم
          </label>
          <Button type="submit" disabled={!valid || pending}>فروش بخشی یا کل سهم</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
