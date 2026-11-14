import { describe, expect, it } from "vitest";
import { normalizeDigits, parseNumber, toFaDigits } from "@/lib/digits";
import { fmtMoney, fmtPct } from "@/lib/format";
import { dayKey, fromJalali, parseJalali, startOfTehranWeek, tehranParts } from "@/lib/jalali";
import { holdingSessions, isMarketOpen } from "@/lib/market";

describe("digits", () => {
  it("accepts Persian, Arabic and Latin digits with separators", () => {
    expect(normalizeDigits("۱۲٬۳۴۵")).toBe("12345");
    expect(parseNumber("٤٥٦")).toBe(456);
    expect(parseNumber("1,250.5")).toBe(1250.5);
    expect(parseNumber("۲٫۵")).toBe(2.5);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
    expect(toFaDigits(2026)).toBe("۲۰۲۶");
  });
});

describe("format", () => {
  it("uses compact Persian units for Toman", () => {
    expect(fmtMoney(1_500_000)).toBe("۱٫۵ میلیون تومان");
    expect(fmtMoney(2_340_000_000)).toBe("۲٫۳۴ میلیارد تومان");
    expect(fmtMoney(-25_000, { signed: true })).toBe("−۲۵ هزار تومان");
    expect(fmtMoney(1_000, { currency: "rial", compact: false })).toBe("۱۰٬۰۰۰ ریال");
    expect(fmtPct(12.34, { signed: true })).toBe("+۱۲٫۳٪");
  });
});

describe("jalali + Tehran time", () => {
  it("round-trips Jalali dates at UTC+03:30", () => {
    const d = fromJalali(1405, 1, 1, 9, 0);
    expect(d.toISOString()).toBe("2026-03-21T05:30:00.000Z");
    expect(tehranParts(d)).toMatchObject({ jy: 1405, jm: 1, jd: 1, hour: 9, weekday: 0 });
    expect(dayKey(d)).toBe("1405-01-01");
  });
  it("parses typed Jalali dates", () => {
    expect(parseJalali("۱۴۰۵/۰۸/۲۳")?.getTime()).toBe(fromJalali(1405, 8, 23).getTime());
    expect(parseJalali("1405/13/01")).toBeNull();
  });
  it("weeks start on Saturday", () => {
    const wed = fromJalali(1405, 1, 5, 10);
    expect(dayKey(startOfTehranWeek(wed))).toBe("1405-01-01");
  });
});

describe("market", () => {
  it("is open Sat–Wed 09:00–12:30 Tehran", () => {
    expect(isMarketOpen(fromJalali(1405, 1, 1, 9, 0))).toBe(true);
    expect(isMarketOpen(fromJalali(1405, 1, 1, 12, 30))).toBe(false);
    expect(isMarketOpen(fromJalali(1405, 1, 6, 10, 0))).toBe(false); // Thursday
  });
  it("counts holding sessions on trading days only", () => {
    expect(holdingSessions(fromJalali(1405, 1, 5, 10), fromJalali(1405, 1, 8, 10))).toBe(2); // Wed → Sat
    expect(holdingSessions(fromJalali(1405, 1, 1, 10), fromJalali(1405, 1, 1, 11))).toBe(1);
  });
});
