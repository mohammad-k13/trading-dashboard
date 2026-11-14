"use client";
import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from "@tanstack/react-table";
import { ArrowUpDown, ListOrdered, Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { EmptyState } from "@/components/common";
import { JalaliPicker } from "@/components/jalali-picker";
import { Money, Num } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import type { Order, OrderStatus } from "@/lib/db/schema";
import { fmtPrice, fmtRatio } from "@/lib/format";
import { fmtJalaliDateTime } from "@/lib/jalali";
import { MODE_LABEL, SIDE_LABEL, SOURCE_LABEL, STATUS_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { OrderDrawer } from "./order-drawer";

export const STATUS_VARIANT: Record<OrderStatus, "default" | "profit" | "loss" | "warn" | "accent" | "outline"> = {
  draft: "outline",
  blocked: "loss",
  approved: "accent",
  sent: "warn",
  filled: "profit",
  partially_filled: "warn",
  cancelled: "default",
  expired: "default",
};

export function OrdersView({ rows, showMode, initialOpen }: { rows: Order[]; showMode: boolean; initialOpen: number | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [sorting, setSorting] = useState<SortingState>([{ id: "createdAt", desc: true }]);
  const [openId, setOpenId] = useState<number | null>(initialOpen);
  const [symbol, setSymbol] = useState(sp.get("symbol") ?? "");

  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(sp.toString());
    if (v) next.set(k, v); else next.delete(k);
    next.delete("open");
    start(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };
  const statuses = (sp.get("status") ?? "").split(",").filter(Boolean);
  const toggleStatus = (s: string) => setParam("status", (statuses.includes(s) ? statuses.filter((x) => x !== s) : [...statuses, s]).join(",") || null);

  const columns = useMemo<ColumnDef<Order>[]>(() => [
    { accessorKey: "createdAt", header: "زمان", cell: ({ row }) => <Num className="text-xs text-muted-foreground">{fmtJalaliDateTime(row.original.createdAt)}</Num>, sortingFn: "datetime" },
    { accessorKey: "symbol", header: "نماد", cell: ({ row }) => (
      <div>
        <span className="font-semibold">{row.original.symbol}</span>
        {showMode ? <Badge className="ms-2" variant={row.original.mode === "live" ? "loss" : "default"}>{MODE_LABEL[row.original.mode]}</Badge> : null}
      </div>
    ) },
    { accessorKey: "side", header: "جهت", cell: ({ row }) => <span className={row.original.side === "buy" ? "text-profit" : "text-loss"}>{SIDE_LABEL[row.original.side]}</span> },
    { accessorKey: "qty", header: "تعداد", cell: ({ getValue }) => <Num>{(getValue() as number).toLocaleString("fa-IR")}</Num> },
    { accessorKey: "priceRial", header: "قیمت", cell: ({ getValue }) => <Num>{fmtPrice(getValue() as number)}</Num> },
    { id: "value", header: "ارزش", accessorFn: (o) => o.qty * o.priceRial, cell: ({ getValue }) => <Money toman={(getValue() as number) / 10} /> },
    { accessorKey: "stopRial", header: "حد ضرر", cell: ({ getValue }) => <Num>{fmtPrice(getValue() as number | null)}</Num> },
    { accessorKey: "rrPlanned", header: "R:R", cell: ({ getValue }) => <Num>{fmtRatio(getValue() as number | null)}</Num> },
    { accessorKey: "status", header: "وضعیت", cell: ({ row }) => <Badge variant={STATUS_VARIANT[row.original.status]}>{STATUS_LABEL[row.original.status]}</Badge> },
    { accessorKey: "source", header: "منبع", cell: ({ row }) => <span className="text-xs">{SOURCE_LABEL[row.original.source]}</span> },
  ], [showMode]);

  const table = useReactTable({ data: rows, columns, state: { sorting }, onSortingChange: setSorting, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel() });

  return (
    <>
      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <form onSubmit={(e) => { e.preventDefault(); setParam("symbol", symbol.trim() || null); }} className="relative">
            <Search className="pointer-events-none absolute top-3 start-3 size-4 text-muted-foreground" aria-hidden />
            <Input aria-label="جستجوی نماد" placeholder="نماد…" value={symbol} onChange={(e) => setSymbol(e.target.value)} onBlur={() => setParam("symbol", symbol.trim() || null)} className="ps-9" />
          </form>
          <Select aria-label="منبع" value={sp.get("source") ?? ""} onChange={(e) => setParam("source", e.target.value || null)}>
            <option value="">همه‌ی منابع</option>
            {Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <JalaliPicker label="از تاریخ" value={sp.get("from") ?? ""} onChange={(v) => setParam("from", v || null)} />
          <JalaliPicker label="تا تاریخ" value={sp.get("to") ?? ""} onChange={(v) => setParam("to", v || null)} />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="فیلتر وضعیت">
          {(Object.keys(STATUS_LABEL) as OrderStatus[]).map((s) => (
            <button key={s} type="button" aria-pressed={statuses.includes(s)} onClick={() => toggleStatus(s)}
              className={cn("cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors", statuses.includes(s) ? "border-primary bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted")}>
              {STATUS_LABEL[s]}
            </button>
          ))}
          {sp.toString() && sp.toString() !== `open=${sp.get("open")}` ? (
            <Button variant="link" size="sm" onClick={() => { setSymbol(""); start(() => router.replace(pathname)); }}>حذف فیلترها</Button>
          ) : null}
        </div>
      </Card>

      <Card className={cn("overflow-hidden", pending && "opacity-60")}>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((h) => (
                      <th key={h.id} className="px-3 py-2.5 text-start font-medium first:ps-5" aria-sort={h.column.getIsSorted() === "asc" ? "ascending" : h.column.getIsSorted() === "desc" ? "descending" : "none"}>
                        <button type="button" onClick={h.column.getToggleSortingHandler()} className="inline-flex items-center gap-1 cursor-pointer hover:text-foreground">
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          <ArrowUpDown className="size-3 opacity-50" aria-hidden />
                        </button>
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((r) => (
                  <tr key={r.id} tabIndex={0} onClick={() => setOpenId(r.original.id)} onKeyDown={(e) => { if (e.key === "Enter") setOpenId(r.original.id); }}
                    className="cursor-pointer border-t hover:bg-muted/50 focus-visible:bg-muted/50" data-testid="order-row">
                    {r.getVisibleCells().map((c) => <td key={c.id} className="px-3 py-2.5 first:ps-5">{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={ListOrdered} title="سفارشی با این فیلترها پیدا نشد" description="فیلترها را تغییر بده یا سفارش جدیدی ثبت کن." href="/orders/new" cta="ثبت سفارش" />
        )}
        <p className="border-t px-5 py-2 text-xs text-muted-foreground"><Num>{rows.length.toLocaleString("fa-IR")}</Num> سفارش</p>
      </Card>

      <OrderDrawer id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
