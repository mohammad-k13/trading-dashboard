"use client";
import { Copy, KeyRound } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { changePasswordAction, rotateIngestTokenAction, saveSettingsAction, wipeDataAction } from "@/app/actions";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { parseNumber, toFaDigits } from "@/lib/digits";

type Values = {
  startCapitalToman: number;
  maxLossPerTradeToman: number;
  maxDailyLossToman: number;
  maxPositionPct: number;
  buyFeePct: number;
  sellFeePct: number;
  currency: "toman" | "rial";
};

const FIELDS: { key: Exclude<keyof Values, "currency">; label: string; money?: boolean; hint?: string }[] = [
  { key: "startCapitalToman", label: "سرمایه‌ی اولیه (تومان)", money: true },
  { key: "maxLossPerTradeToman", label: "سقف ضرر هر معامله (تومان)", money: true, hint: "ضرر در حد ضرر، بعد از کارمزد" },
  { key: "maxDailyLossToman", label: "سقف ضرر روزانه (تومان)", money: true },
  { key: "maxPositionPct", label: "سقف اندازه‌ی هر پوزیشن (٪ سرمایه)" },
  { key: "buyFeePct", label: "کارمزد خرید (٪)", hint: "پیش‌فرض ۰٫۳۷۱۲٪" },
  { key: "sellFeePct", label: "کارمزد فروش با مالیات (٪)", hint: "پیش‌فرض ۰٫۸۸٪ (شامل ۰٫۵٪ مالیات)" },
];

export function SettingsForm({ initial }: { initial: Values }) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((f) => [f.key, toFaDigits(String(initial[f.key]))])));
  const [currency, setCurrency] = useState(initial.currency);
  const [pending, start] = useTransition();
  const parsed = Object.fromEntries(FIELDS.map((f) => [f.key, parseNumber(vals[f.key])])) as Record<string, number | null>;
  const invalid = FIELDS.some((f) => parsed[f.key] === null || (parsed[f.key] ?? -1) < 0);

  const save = () => start(async () => {
    const r = await saveSettingsAction({
      startCapitalToman: Math.round(parsed.startCapitalToman!),
      maxLossPerTradeToman: Math.round(parsed.maxLossPerTradeToman!),
      maxDailyLossToman: Math.round(parsed.maxDailyLossToman!),
      maxPositionPct: parsed.maxPositionPct!,
      buyFeePct: parsed.buyFeePct!,
      sellFeePct: parsed.sellFeePct!,
      currency,
    });
    if (r.ok) toast.success(r.message ?? "ذخیره شد"); else toast.error(r.error);
  });

  return (
    <Card>
      <CardHeader><CardTitle>سرمایه، ریسک و کارمزد</CardTitle></CardHeader>
      <CardContent>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (!invalid) save(); }}>
          {FIELDS.map((f) => (
            <Field key={f.key} label={f.label} htmlFor={f.key} hint={f.money && parsed[f.key] ? undefined : f.hint} error={parsed[f.key] === null ? "عدد معتبر وارد کن" : undefined}>
              <Input readOnly={f.key==="startCapitalToman"} id={f.key} inputMode="decimal" dir="ltr" className="text-end" value={vals[f.key]} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} aria-invalid={parsed[f.key] === null} />
              {f.money && parsed[f.key] ? <span className="text-xs text-muted-foreground">≈ <Money toman={parsed[f.key]!} /></span> : null}
            </Field>
          ))}
          <Field label="واحد نمایش پول" htmlFor="currency" hint="قیمت سهم همیشه به ریال است.">
            <Select id="currency" value={currency} onChange={(e) => setCurrency(e.target.value as "toman" | "rial")}>
              <option value="toman">تومان</option>
              <option value="rial">ریال</option>
            </Select>
          </Field>
          <div className="flex items-end sm:col-span-2">
            <Button type="submit" disabled={pending || invalid}>{pending ? "در حال ذخیره…" : "ذخیره‌ی تنظیمات"}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function PasswordCard({ usingEnv }: { usingEnv: boolean }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>تغییر رمز عبور</CardTitle>
          <CardDescription>{usingEnv ? "الان رمز از ADMIN_PASSWORD_HASH خوانده می‌شود. بعد از تغییر، رمز جدید در پایگاه داده نگه داشته می‌شود." : "رمز در پایگاه داده نگه داشته می‌شود."}</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <form className="grid gap-3" onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await changePasswordAction({ current, next });
            if (r.ok) { toast.success(r.message ?? "انجام شد"); setCurrent(""); setNext(""); } else toast.error(r.error);
          });
        }}>
          <Field label="رمز فعلی" htmlFor="pw-current"><Input id="pw-current" type="password" dir="ltr" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></Field>
          <Field label="رمز جدید" htmlFor="pw-next" hint="حداقل ۸ کاراکتر"><Input id="pw-next" type="password" dir="ltr" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} /></Field>
          <Button type="submit" variant="outline" disabled={pending || next.length < 8 || !current}>تغییر رمز</Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function IngestTokenCard({ rotated }: { rotated: boolean }) {
  const [token, setToken] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>توکن ورود داده (API)</CardTitle>
          <CardDescription>برای <code dir="ltr">POST /api/ingest</code> از اسکریپت‌های محلی. {rotated ? "توکن تعویض‌شده فعال است؛ INGEST_TOKEN دیگر پذیرفته نمی‌شود." : "الان INGEST_TOKEN از متغیر محیطی استفاده می‌شود."}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3">
        {token ? (
          <div className="grid gap-2">
            <p className="text-xs text-warn">این توکن فقط همین یک بار نمایش داده می‌شود. همین حالا کپی‌اش کن.</p>
            <div className="flex gap-2">
              <code dir="ltr" className="flex-1 truncate rounded-md bg-muted px-3 py-2 text-xs" data-testid="new-token">{token}</code>
              <Button size="icon" variant="outline" aria-label="کپی" onClick={() => navigator.clipboard.writeText(token).then(() => toast.success("کپی شد"))}><Copy /></Button>
            </div>
          </div>
        ) : null}
        <Button variant="outline" disabled={pending} onClick={() => {
          if (!confirm("توکن فعلی باطل می‌شود و اسکریپت‌ها باید توکن جدید را بگیرند. ادامه می‌دهی؟")) return;
          start(async () => {
            const r = await rotateIngestTokenAction();
            if (r.ok && r.data) setToken(r.data.token); else if (!r.ok) toast.error(r.error);
          });
        }}><KeyRound />تعویض توکن</Button>
      </CardContent>
    </Card>
  );
}

export function DangerZone() {
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  return (
    <Card className="border-loss/40">
      <CardHeader>
        <div>
          <CardTitle className="text-loss">پاک کردن همه‌ی داده‌ها</CardTitle>
          <CardDescription>همه‌ی سفارش‌ها، اجراها، معاملات، ژورنال، فعالیت‌ها و اسنپ‌شات‌ها (آزمایشی و واقعی) حذف می‌شوند؛ تنظیمات می‌ماند. برای حذف داده‌ی نمونه قبل از شروع کار واقعی. قبلش از صفحه‌ی «ورود و خروج داده» خروجی بگیر.</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <form className="grid gap-3" onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await wipeDataAction(text);
            if (r.ok) { toast.success(r.message ?? "انجام شد"); setText(""); } else toast.error(r.error);
          });
        }}>
          <Field label="برای تأیید بنویس: حذف" htmlFor="wipe-confirm">
            <Input id="wipe-confirm" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
          </Field>
          <Button type="submit" variant="destructive" disabled={pending || text.trim() !== "حذف"}>پاک کردن همه‌ی داده‌ها</Button>
        </form>
      </CardContent>
    </Card>
  );
}
