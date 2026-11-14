import { addDays, startOfTehranDay, tehranParts } from "./jalali";

/** Tehran Stock Exchange: Saturday–Wednesday, 09:00–12:30 Tehran time. Public holidays are not modeled. */
export function isTradingDay(date: Date): boolean {
  return tehranParts(date).weekday <= 4;
}

export function isMarketOpen(now: Date = new Date()): boolean {
  if (!isTradingDay(now)) return false;
  const { hour, minute } = tehranParts(now);
  const mins = hour * 60 + minute;
  return mins >= 9 * 60 && mins < 12 * 60 + 30;
}

/** Number of trading sessions from open day to close day, inclusive (minimum 1). */
export function holdingSessions(openedAt: Date, closedAt: Date): number {
  let d = startOfTehranDay(openedAt);
  const end = startOfTehranDay(closedAt).getTime();
  let n = 0;
  for (let guard = 0; d.getTime() <= end && guard < 3660; guard++) {
    if (isTradingDay(d)) n++;
    d = addDays(d, 1);
  }
  return Math.max(1, n);
}
