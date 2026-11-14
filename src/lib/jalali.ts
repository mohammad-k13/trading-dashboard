import { toGregorian, toJalaali, jalaaliMonthLength } from "jalaali-js";
import { normalizeDigits, toFaDigits } from "./digits";

/** Iran has had no DST since 2022: Tehran is fixed at UTC+03:30. */
export const TEHRAN_OFFSET_MIN = 210;
const OFFSET_MS = TEHRAN_OFFSET_MIN * 60_000;

export const JALALI_MONTHS = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
] as const;

/** Index 0 = Saturday (شنبه) … 6 = Friday (جمعه). */
export const WEEKDAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"] as const;

export type TehranParts = {
  jy: number; jm: number; jd: number;
  hour: number; minute: number;
  /** 0 = Saturday … 6 = Friday */
  weekday: number;
};

export function tehranParts(date: Date): TehranParts {
  const t = new Date(date.getTime() + OFFSET_MS);
  const { jy, jm, jd } = toJalaali(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  return { jy, jm, jd, hour: t.getUTCHours(), minute: t.getUTCMinutes(), weekday: (t.getUTCDay() + 1) % 7 };
}

/** UTC instant of a Jalali date + Tehran wall-clock time. */
export function fromJalali(jy: number, jm: number, jd: number, hour = 0, minute = 0): Date {
  const { gy, gm, gd } = toGregorian(jy, jm, jd);
  return new Date(Date.UTC(gy, gm - 1, gd, hour, minute) - OFFSET_MS);
}

export function startOfTehranDay(date: Date): Date {
  const p = tehranParts(date);
  return fromJalali(p.jy, p.jm, p.jd);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

/** Saturday 00:00 Tehran of the week containing date. */
export function startOfTehranWeek(date: Date): Date {
  return addDays(startOfTehranDay(date), -tehranParts(date).weekday);
}

export function startOfJalaliMonth(date: Date): Date {
  const p = tehranParts(date);
  return fromJalali(p.jy, p.jm, 1);
}

export function addJalaliMonths(date: Date, months: number): Date {
  const p = tehranParts(date);
  let m = p.jm - 1 + months;
  const jy = p.jy + Math.floor(m / 12);
  m = ((m % 12) + 12) % 12;
  const jd = Math.min(p.jd, jalaaliMonthLength(jy, m + 1));
  return fromJalali(jy, m + 1, jd, p.hour, p.minute);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Stable key like 1405-08-23 (Latin digits) for grouping. */
export function dayKey(date: Date): string {
  const p = tehranParts(date);
  return `${p.jy}-${pad(p.jm)}-${pad(p.jd)}`;
}

export function monthKey(date: Date): string {
  const p = tehranParts(date);
  return `${p.jy}-${pad(p.jm)}`;
}

export function weekKey(date: Date): string {
  return dayKey(startOfTehranWeek(date));
}

export function dayKeyToDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return fromJalali(y ?? 1400, m ?? 1, d ?? 1);
}

/** ۱۴۰۵/۰۸/۲۳ */
export function fmtJalali(date: Date | null | undefined): string {
  if (!date) return "—";
  const p = tehranParts(date);
  return toFaDigits(`${p.jy}/${pad(p.jm)}/${pad(p.jd)}`);
}

/** ۲۳ آبان ۱۴۰۵ */
export function fmtJalaliLong(date: Date, withWeekday = false): string {
  const p = tehranParts(date);
  const base = `${toFaDigits(p.jd)} ${JALALI_MONTHS[p.jm - 1]} ${toFaDigits(p.jy)}`;
  return withWeekday ? `${WEEKDAYS[p.weekday]} ${base}` : base;
}

export function fmtJalaliMonth(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return `${JALALI_MONTHS[(m ?? 1) - 1]} ${toFaDigits(y ?? 0)}`;
}

/** ۱۴:۰۵ Tehran */
export function fmtTime(date: Date): string {
  const p = tehranParts(date);
  return toFaDigits(`${pad(p.hour)}:${pad(p.minute)}`);
}

export function fmtJalaliDateTime(date: Date): string {
  return `${fmtJalali(date)} ${fmtTime(date)}`;
}

/** Parses 1405/8/23 or ۱۴۰۵-۰۸-۲۳ → Tehran midnight. */
export function parseJalali(input: string): Date | null {
  const m = normalizeDigits(input).match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/);
  if (!m) return null;
  const jy = Number(m[1]);
  const jm = Number(m[2]);
  const jd = Number(m[3]);
  if (jm < 1 || jm > 12 || jd < 1 || jd > jalaaliMonthLength(jy, jm)) return null;
  return fromJalali(jy, jm, jd);
}

export { jalaaliMonthLength };
