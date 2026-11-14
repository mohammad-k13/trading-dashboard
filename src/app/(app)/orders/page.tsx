import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import type { OrderStatus, Source } from "@/lib/db/schema";
import { addDays, parseJalali } from "@/lib/jalali";
import { getModeFilter } from "@/lib/mode";
import { getOrders } from "@/lib/queries";
import { OrdersView } from "./orders-view";

export const metadata: Metadata = { title: "سفارش‌ها" };

const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? v.split(",") : []).filter(Boolean);

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const mode = await getModeFilter();
  const from = typeof sp.from === "string" ? parseJalali(sp.from.replace(/-/g, "/")) : null;
  const to = typeof sp.to === "string" ? parseJalali(sp.to.replace(/-/g, "/")) : null;
  const rows = await getOrders({
    mode,
    status: list(sp.status) as OrderStatus[],
    source: list(sp.source) as Source[],
    symbol: typeof sp.symbol === "string" ? sp.symbol : undefined,
    from: from ?? undefined,
    to: to ? addDays(to, 1) : undefined,
  });
  const open = typeof sp.open === "string" ? Number(sp.open) : null;
  return (
    <>
      <PageHeader title="سفارش‌ها" description="همه‌ی سفارش‌ها با وضعیت، ریسک و اجرا. روی هر ردیف کلیک کن تا جزئیات باز شود.">
        <Button asChild><Link href="/orders/new">ثبت سفارش</Link></Button>
      </PageHeader>
      <OrdersView rows={rows} showMode={mode === "all"} initialOpen={open} />
    </>
  );
}
