import type { Metadata } from "next";
import { PageHeader } from "@/components/common";
import {cashRial} from "@/lib/queries";
import { feesOf, getSettings, knownSymbols, setupTagsInUse } from "@/lib/queries";
import { OrderForm } from "./order-form";

export const metadata: Metadata = { title: "ثبت سفارش" };

export default async function NewOrderPage({searchParams}:{searchParams:Promise<{symbol?:string;strategy?:string}>}) {
  const params=await searchParams;
  const [s, symbols, tags] = await Promise.all([getSettings(), knownSymbols(), setupTagsInUse()]);
  return (
    <>
      <PageHeader title="خرید تمرینی" description={`موجودی نقد ${Math.floor(await cashRial(s.id)/10).toLocaleString("fa-IR")} تومان • قیمت آخرین معامله از TSETMC دریافت می‌شود. مبلغ هر سهم به ریال است.`} />
      <OrderForm
        initialSymbol={typeof params.symbol==="string"?params.symbol.slice(0,30):""}
        strategy={params.strategy==="1"}
        defaultMode={"paper"}
        fees={feesOf(s)}
        limits={{ maxLossPerTradeToman: s.maxLossPerTradeToman, maxPositionPct: s.maxPositionPct }}
        symbols={symbols}
        tagSuggestions={tags}
      />
    </>
  );
}
