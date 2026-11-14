import { BookOpen } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/common";
import { Card } from "@/components/ui/card";
import { getModeFilter } from "@/lib/mode";
import { getTrades } from "@/lib/queries";
import { JournalList } from "./journal-list";

export const metadata: Metadata = { title: "ژورنال" };

export default async function JournalPage() {
  const mode = await getModeFilter();
  const trades = (await getTrades({ mode })).reverse();
  return (
    <>
      <PageHeader title="ژورنال" description="برای هر معامله‌ی بسته‌شده احساس، اشتباه‌ها، درس و نمره را ثبت کن. اشتباه‌ها مستقیم در گزارش انضباط حساب می‌شوند." />
      {trades.length ? (
        <JournalList trades={trades} showMode={mode === "all"} />
      ) : (
        <Card><EmptyState icon={BookOpen} title="هنوز معامله‌ی بسته‌شده‌ای نداری" description="بعد از بستن اولین معامله می‌توانی اینجا برایش یادداشت بنویسی." href="/orders" cta="رفتن به سفارش‌ها" /></Card>
      )}
    </>
  );
}
