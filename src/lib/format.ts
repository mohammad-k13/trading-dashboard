import { toFaDigits } from "./digits";

export type Currency = "toman" | "rial";

const nf = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 });

export function fmtInt(n: number): string {
  return nf.format(Math.round(n));
}

export function fmtDec(n: number, digits: 1 | 2 = 1): string {
  return (digits === 1 ? nf1 : nf2).format(n);
}

const MINUS = "−";

function sign(n: number, signed: boolean): string {
  if (n < 0) return MINUS;
  if (signed && n > 0) return "+";
  return "";
}

/**
 * Money given in Toman, displayed in the chosen currency.
 * compact: ۱٫۲ میلیون تومان; full: ۱٬۲۳۴٬۵۰۰ تومان.
 */
export function fmtMoney(
  toman: number,
  opts: { currency?: Currency; compact?: boolean; signed?: boolean; unit?: boolean } = {},
): string {
  const { currency = "toman", compact = true, signed = false, unit = true } = opts;
  const value = currency === "rial" ? toman * 10 : toman;
  const abs = Math.abs(value);
  const unitName = currency === "rial" ? "ریال" : "تومان";
  let body: string;
  if (compact && abs >= 1_000_000_000) body = `${nf2.format(abs / 1_000_000_000)} میلیارد`;
  else if (compact && abs >= 1_000_000) body = `${nf1.format(abs / 1_000_000)} میلیون`;
  else if (compact && abs >= 10_000) body = `${nf.format(abs / 1_000)} هزار`;
  else body = nf.format(abs);
  return `${sign(value, signed)}${body}${unit ? ` ${unitName}` : ""}`;
}

/** Share price, always Rial. */
export function fmtPrice(rial: number | null | undefined): string {
  if (rial === null || rial === undefined) return "—";
  return nf.format(rial);
}

export function fmtPct(pct: number | null | undefined, opts: { signed?: boolean; digits?: 1 | 2 } = {}): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return "—";
  const { signed = false, digits = 1 } = opts;
  return `${sign(pct, signed)}${(digits === 1 ? nf1 : nf2).format(Math.abs(pct))}٪`;
}

export function fmtR(r: number | null | undefined, signed = true): string {
  if (r === null || r === undefined || !Number.isFinite(r)) return "—";
  return `${sign(r, signed)}${nf2.format(Math.abs(r))}R`;
}

export function fmtRatio(x: number | null | undefined): string {
  if (x === null || x === undefined) return "—";
  if (!Number.isFinite(x)) return "∞";
  return nf2.format(x);
}

export { toFaDigits };
