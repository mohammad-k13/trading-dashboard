import type { Metadata } from "next";
import { PageHeader } from "@/components/common";
import { getModeFilter, writeMode } from "@/lib/mode";
import { feesOf, getSettings, knownSymbols, setupTagsInUse } from "@/lib/queries";
import { OrderForm } from "./order-form";

export const metadata: Metadata = { title: "ثبت سفارش" };

export default async function NewOrderPage() {
  const [mode, s, symbols, tags] = await Promise.all([getModeFilter(), getSettings(), knownSymbols(), setupTagsInUse()]);
  return (
    <>
      <PageHeader title="ثبت سفارش" description="قبل از ثبت، ریسک سفارش با قوانین تنظیمات سنجیده می‌شود. سفارش مسدود هم برای ثبت در سابقه ذخیره می‌شود." />
      <OrderForm
        defaultMode={writeMode(mode)}
        fees={feesOf(s)}
        limits={{ maxLossPerTradeToman: s.maxLossPerTradeToman, maxPositionPct: s.maxPositionPct }}
        symbols={symbols}
        tagSuggestions={tags}
      />
    </>
  );
}
