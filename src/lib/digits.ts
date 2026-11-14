const FA = "۰۱۲۳۴۵۶۷۸۹";
const AR = "٠١٢٣٤٥٦٧٨٩";

/** Persian/Arabic digits → Latin, strips thousands separators, Persian decimal mark → ".". */
export function normalizeDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const fa = FA.indexOf(ch);
    const ar = AR.indexOf(ch);
    if (fa >= 0) out += String(fa);
    else if (ar >= 0) out += String(ar);
    else if (ch === "٫") out += ".";
    else if (ch === "," || ch === "٬" || ch === "،" || ch === "_" || ch === " " || ch === "‌") continue;
    else out += ch;
  }
  return out.trim();
}

/** Parses a number typed with Persian or Latin digits. Returns null when empty/invalid. */
export function parseNumber(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") return Number.isFinite(input) ? input : null;
  const s = normalizeDigits(input);
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function toFaDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => FA[Number(d)] ?? d);
}
