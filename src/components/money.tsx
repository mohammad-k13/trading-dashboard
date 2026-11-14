"use client";
import { ArrowDownLeft, ArrowUpLeft, Minus } from "lucide-react";
import { createContext, useContext } from "react";
import { fmtMoney, fmtPct, fmtR, type Currency } from "@/lib/format";
import { cn } from "@/lib/utils";

const CurrencyCtx = createContext<Currency>("toman");

export function CurrencyProvider({ currency, children }: { currency: Currency; children: React.ReactNode }) {
  return <CurrencyCtx.Provider value={currency}>{children}</CurrencyCtx.Provider>;
}

export function useCurrency() {
  return useContext(CurrencyCtx);
}

/** Numeric runs are isolated so signs and digits render correctly inside RTL text. */
export function Num({ children, className }: { children: React.ReactNode; className?: string }) {
  return <bdi className={cn("num", className)}>{children}</bdi>;
}

export function Money({ toman, compact = true, signed = false, className }: { toman: number; compact?: boolean; signed?: boolean; className?: string }) {
  const currency = useCurrency();
  return <Num className={className}>{fmtMoney(toman, { currency, compact, signed })}</Num>;
}

export function tone(n: number | null | undefined) {
  if (n === null || n === undefined || n === 0) return "text-muted-foreground";
  return n > 0 ? "text-profit" : "text-loss";
}

/** Profit/loss: color + sign + arrow, never color alone. */
export function Pnl({ toman, pct, r, compact = true, className, icon = true }: { toman?: number; pct?: number | null; r?: number | null; compact?: boolean; className?: string; icon?: boolean }) {
  const currency = useCurrency();
  const ref = toman ?? pct ?? r ?? 0;
  const Icon = ref > 0 ? ArrowUpLeft : ref < 0 ? ArrowDownLeft : Minus;
  const parts: string[] = [];
  if (toman !== undefined) parts.push(fmtMoney(toman, { currency, compact, signed: true }));
  if (pct !== undefined && pct !== null) parts.push(toman !== undefined ? `(${fmtPct(pct, { signed: true })})` : fmtPct(pct, { signed: true }));
  if (r !== undefined && r !== null) parts.push(fmtR(r));
  return (
    <span className={cn("inline-flex items-center gap-1 font-medium", tone(ref), className)}>
      {icon ? <Icon aria-hidden className="size-3.5 shrink-0" /> : null}
      <bdi className="num">{parts.join(" ")}</bdi>
    </span>
  );
}
