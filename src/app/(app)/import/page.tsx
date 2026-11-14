import { Download } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getModeFilter, writeMode } from "@/lib/mode";
import { CsvImport } from "./csv-import";

export const metadata: Metadata = { title: "ورود و خروج داده" };

const EXPORTS = [
  ["trades", "معاملات"],
  ["orders", "سفارش‌ها"],
  ["fills", "اجراها"],
  ["equity", "اسنپ‌شات سرمایه"],
  ["activities", "فعالیت‌ها"],
  ["journal", "ژورنال"],
] as const;

export default async function ImportPage() {
  const mode = await getModeFilter();
  return (
    <>
      <PageHeader title="ورود و خروج داده" description="فایل CSV وارد کن یا از همه‌چیز خروجی بگیر. برای همگام‌سازی خودکار از اسکریپت‌ها، API ورود داده را ببین (docs/ingest.md)." />
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <CsvImport defaultMode={writeMode(mode)} />
        <Card>
          <CardHeader>
            <div>
              <CardTitle>خروجی</CardTitle>
              <CardDescription>همه‌ی حالت‌ها (آزمایشی و واقعی) با ستون mode.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-2">
            <Button asChild><a href="/api/export?format=json" download><Download />خروجی کامل JSON</a></Button>
            <div className="grid grid-cols-2 gap-2">
              {EXPORTS.map(([t, l]) => (
                <Button key={t} asChild variant="outline" size="sm"><a href={`/api/export?format=csv&table=${t}`} download>CSV {l}</a></Button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
