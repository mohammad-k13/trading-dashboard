import type { Metadata } from "next";
import { PageHeader } from "@/components/common";
import {cashRial} from "@/lib/queries";
import { feesOf, getSettings, knownSymbols, setupTagsInUse } from "@/lib/queries";
import { OrderForm } from "./order-form";

export const metadata: Metadata = { title: "ثبت سفارش" };

export default async function NewOrderPage() {
  const [s, symbols, tags] = await Promise.all([getSettings(), knownSymbols(), setupTagsInUse()]);
  return (
    <>
      <PageHeader title="خرید تمرینی" description={`موجودی نقد ${Math.floor(await cashRial(s.id)/10).toLocaleString("fa-IR")} تومان • قیمت هر سهم را به ریال وارد کن. خرید با همین قیمت انجام می‌شود.`} />
      <OrderForm
        defaultMode={"paper"}
        fees={feesOf(s)}
        limits={{ maxLossPerTradeToman: s.maxLossPerTradeToman, maxPositionPct: s.maxPositionPct }}
        symbols={symbols}
        tagSuggestions={tags}
      />
    </>
  );
}
