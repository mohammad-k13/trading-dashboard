"use client";
import { FileUp } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { importCsvAction } from "@/app/actions";
import { Num } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/input";
import { parseCsv } from "@/lib/csv";

const COLUMNS = {
  trades: "symbol,qty,buy,sell,opened,closed,reason,pnl_rial,r,stop,target,setup_tags,source,external_id",
  orders: "symbol,side,qty,price,stop,target,status,created_at,source,setup_tags,note,external_id",
  equity: "t,equity,cash",
  activities: "ts,type,symbol,title,external_id",
} as const;
type Kind = keyof typeof COLUMNS;

export function CsvImport({ defaultMode }: { defaultMode: "paper" | "live" }) {
  const [mode, setMode] = useState(defaultMode);
  const [kind, setKind] = useState<Kind>("trades");
  const [rows, setRows] = useState<Record<string, string>[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<{ inserted: number; updated: number; skipped: number; errors: { index: number; message: string }[] } | null>(null);
  const [pending, start] = useTransition();

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>ورود CSV</CardTitle>
          <CardDescription>قیمت‌ها و مبالغ به ریال. ردیف‌های تکراری (همان external_id یا همان مقادیر) دوباره ثبت نمی‌شوند.</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="حالت" htmlFor="imp-mode">
            <Select id="imp-mode" value={mode} onChange={(e) => setMode(e.target.value as "paper" | "live")}>
              <option value="paper">آزمایشی</option>
              <option value="live">واقعی</option>
            </Select>
          </Field>
          <Field label="نوع داده" htmlFor="imp-kind">
            <Select id="imp-kind" value={kind} onChange={(e) => { setKind(e.target.value as Kind); setResult(null); }}>
              <option value="trades">معاملات بسته‌شده</option>
              <option value="orders">سفارش‌ها</option>
              <option value="equity">اسنپ‌شات سرمایه</option>
              <option value="activities">فعالیت‌ها</option>
            </Select>
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">ستون‌ها: <code dir="ltr" className="break-all">{COLUMNS[kind]}</code></p>
        <label className="grid cursor-pointer place-items-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center text-sm text-muted-foreground hover:bg-muted/50">
          <FileUp className="size-6" aria-hidden />
          {fileName ? <span className="text-foreground">{fileName}، <Num>{(rows?.length ?? 0).toLocaleString("fa-IR")}</Num> ردیف</span> : "فایل CSV را انتخاب کن"}
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setFileName(f.name);
            setResult(null);
            setRows(parseCsv(await f.text()));
          }} />
        </label>
        {rows?.length ? (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-xs" dir="ltr">
              <thead className="bg-muted/50"><tr>{Object.keys(rows[0]!).map((k) => <th key={k} className="px-2 py-1.5 text-left font-medium">{k}</th>)}</tr></thead>
              <tbody>{rows.slice(0, 5).map((r, i) => <tr key={i} className="border-t">{Object.values(r).map((v, j) => <td key={j} className="px-2 py-1.5 whitespace-nowrap">{v}</td>)}</tr>)}</tbody>
            </table>
          </div>
        ) : null}
        <Button disabled={!rows?.length || pending} onClick={() => start(async () => {
          const r = await importCsvAction({ mode, kind, rows: rows! });
          if (!r.ok) { toast.error(r.error); return; }
          setResult(r.result);
          toast.success("ورود داده انجام شد");
        })}>{pending ? "در حال ورود…" : "ورود داده"}</Button>
        {result ? (
          <div className="rounded-md bg-muted/60 p-3 text-sm" role="status">
            <p>جدید: <Num>{result.inserted.toLocaleString("fa-IR")}</Num>، به‌روز شده: <Num>{result.updated.toLocaleString("fa-IR")}</Num>، بدون تغییر: <Num>{result.skipped.toLocaleString("fa-IR")}</Num>، خطا: <Num>{result.errors.length.toLocaleString("fa-IR")}</Num></p>
            {result.errors.length ? <ul className="mt-2 max-h-40 overflow-y-auto text-xs text-loss" dir="ltr">{result.errors.slice(0, 50).map((e) => <li key={e.index}>row {e.index + 2}: {e.message}</li>)}</ul> : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
