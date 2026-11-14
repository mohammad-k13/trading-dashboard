"use client";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmtMoney, fmtInt } from "@/lib/format";
import { useCurrency } from "./money";

function usePalette() {
  const { resolvedTheme } = useTheme();
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(resolvedTheme === "dark"), [resolvedTheme]);
  return dark
    ? { profit: "#3ccf86", loss: "#ff6b6b", primary: "#4fc3c9", muted: "#9aa3b2", grid: "#2b303a", tooltipBg: "#1d2129", border: "#323845", lossSoft: "rgba(255,107,107,0.18)", primarySoft: "rgba(79,195,201,0.14)" }
    : { profit: "#0f8a4b", loss: "#c62f2f", primary: "#0e6f78", muted: "#6b7280", grid: "#e8eaee", tooltipBg: "#ffffff", border: "#e2e5ea", lossSoft: "rgba(198,47,47,0.14)", primarySoft: "rgba(14,111,120,0.12)" };
}

function useMoneyFmt() {
  const currency = useCurrency();
  return {
    axis: (v: number) => fmtMoney(v, { currency, unit: false }),
    full: (v: number, signed = false) => fmtMoney(v, { currency, signed }),
  };
}

function ChartBox({ height = 260, children, label }: { height?: number; children: React.ReactElement; label: string }) {
  return (
    // Charts read left→right (time flows the same way as the axis numbers); the page stays RTL.
    <div dir="ltr" style={{ height }} role="img" aria-label={label} className="w-full">
      <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
    </div>
  );
}

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div dir="rtl" className="rounded-md border bg-card px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex justify-between gap-4">
          <span className="text-muted-foreground">{r.label}</span>
          <bdi className="num font-medium" style={{ color: r.color }}>{r.value}</bdi>
        </p>
      ))}
    </div>
  );
}

export type EquityDatum = { label: string; equity: number; peak: number };

export function EquityChart({ data, startCapital, height = 280 }: { data: EquityDatum[]; startCapital: number; height?: number }) {
  const c = usePalette();
  const f = useMoneyFmt();
  return (
    <ChartBox height={height} label="منحنی سرمایه">
      <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
        <defs>
          <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.primary} stopOpacity={0.22} />
            <stop offset="100%" stopColor={c.primary} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={c.grid} />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: c.muted }} tickLine={false} axisLine={false} minTickGap={40} />
        <YAxis tick={{ fontSize: 11, fill: c.muted }} tickLine={false} axisLine={false} width={64} tickFormatter={f.axis} domain={["auto", "auto"]} />
        <Tooltip
          content={({ active, payload }) => {
            const d = payload?.[0]?.payload as EquityDatum | undefined;
            if (!active || !d) return null;
            const dd = d.equity - d.peak;
            return <TooltipBox title={d.label} rows={[{ label: "سرمایه", value: f.full(d.equity) }, { label: "افت از سقف", value: dd < 0 ? f.full(dd, true) : "—", color: dd < 0 ? c.loss : undefined }]} />;
          }}
        />
        <Area type="monotone" dataKey={(d: EquityDatum) => [d.equity, d.peak]} stroke="none" fill={c.lossSoft} isAnimationActive={false} name="افت" />
        <Area type="monotone" dataKey="equity" stroke={c.primary} strokeWidth={2} fill="url(#eqFill)" isAnimationActive={false} name="سرمایه" />
        <ReferenceLine y={startCapital} stroke={c.muted} strokeDasharray="5 5" label={{ value: "سرمایه اولیه", position: "insideTopLeft", fill: c.muted, fontSize: 11 }} />
      </ComposedChart>
    </ChartBox>
  );
}

export type PnlDatum = { label: string; pnl: number; count?: number };

export function PnlBars({ data, height = 240, label = "سود و زیان" }: { data: PnlDatum[]; height?: number; label?: string }) {
  const c = usePalette();
  const f = useMoneyFmt();
  return (
    <ChartBox height={height} label={label}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
        <CartesianGrid vertical={false} stroke={c.grid} />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: c.muted }} tickLine={false} axisLine={false} minTickGap={12} />
        <YAxis tick={{ fontSize: 11, fill: c.muted }} tickLine={false} axisLine={false} width={64} tickFormatter={f.axis} />
        <ReferenceLine y={0} stroke={c.muted} />
        <Tooltip
          cursor={{ fill: c.primarySoft }}
          content={({ active, payload }) => {
            const d = payload?.[0]?.payload as PnlDatum | undefined;
            if (!active || !d) return null;
            return <TooltipBox title={d.label} rows={[{ label: "سود/زیان خالص", value: f.full(d.pnl, true), color: d.pnl >= 0 ? c.profit : c.loss }, ...(d.count !== undefined ? [{ label: "تعداد معامله", value: fmtInt(d.count) }] : [])]} />;
          }}
        />
        <Bar dataKey="pnl" radius={[3, 3, 0, 0]} isAnimationActive={false}>
          {data.map((d, i) => <Cell key={i} fill={d.pnl >= 0 ? c.profit : c.loss} />)}
        </Bar>
      </BarChart>
    </ChartBox>
  );
}

/** Horizontal bars, labels on the right (RTL reading). */
export function PnlHBars({ data, height }: { data: PnlDatum[]; height?: number }) {
  const c = usePalette();
  const f = useMoneyFmt();
  const h = height ?? Math.max(160, data.length * 28 + 30);
  return (
    <ChartBox height={h} label="سود و زیان به تفکیک">
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
        <CartesianGrid horizontal={false} stroke={c.grid} />
        <XAxis type="number" tick={{ fontSize: 11, fill: c.muted }} tickLine={false} axisLine={false} tickFormatter={f.axis} />
        <YAxis type="category" dataKey="label" orientation="right" tick={{ fontSize: 12, fill: c.muted }} tickLine={false} axisLine={false} width={96} />
        <ReferenceLine x={0} stroke={c.muted} />
        <Tooltip
          cursor={{ fill: c.primarySoft }}
          content={({ active, payload }) => {
            const d = payload?.[0]?.payload as PnlDatum | undefined;
            if (!active || !d) return null;
            return <TooltipBox title={d.label} rows={[{ label: "سود/زیان خالص", value: f.full(d.pnl, true), color: d.pnl >= 0 ? c.profit : c.loss }, ...(d.count !== undefined ? [{ label: "تعداد معامله", value: fmtInt(d.count) }] : [])]} />;
          }}
        />
        <Bar dataKey="pnl" radius={3} isAnimationActive={false} barSize={16}>
          {data.map((d, i) => <Cell key={i} fill={d.pnl >= 0 ? c.profit : c.loss} />)}
        </Bar>
      </BarChart>
    </ChartBox>
  );
}

export function Histogram({ data, height = 220 }: { data: { key: string; count: number; positive: boolean }[]; height?: number }) {
  const c = usePalette();
  return (
    <ChartBox height={height} label="توزیع R">
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={c.grid} />
        <XAxis dataKey="key" tick={{ fontSize: 11, fill: c.muted }} tickLine={false} axisLine={false} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: c.muted }} tickLine={false} axisLine={false} width={32} tickFormatter={(v: number) => fmtInt(v)} />
        <Tooltip
          cursor={{ fill: c.primarySoft }}
          content={({ active, payload }) => {
            const d = payload?.[0]?.payload as { key: string; count: number } | undefined;
            if (!active || !d) return null;
            return <TooltipBox title={`R ${d.key}`} rows={[{ label: "تعداد معامله", value: fmtInt(d.count) }]} />;
          }}
        />
        <Bar dataKey="count" radius={[3, 3, 0, 0]} isAnimationActive={false}>
          {data.map((d, i) => <Cell key={i} fill={d.positive ? c.profit : c.loss} />)}
        </Bar>
      </BarChart>
    </ChartBox>
  );
}

export function CumulativeChart({ data, height = 240 }: { data: { label: string; value: number }[]; height?: number }) {
  const c = usePalette();
  const f = useMoneyFmt();
  return (
    <ChartBox height={height} label="سود و زیان تجمعی">
      <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
        <CartesianGrid vertical={false} stroke={c.grid} />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: c.muted }} tickLine={false} axisLine={false} minTickGap={40} />
        <YAxis tick={{ fontSize: 11, fill: c.muted }} tickLine={false} axisLine={false} width={64} tickFormatter={f.axis} />
        <ReferenceLine y={0} stroke={c.muted} strokeDasharray="4 4" />
        <Tooltip
          content={({ active, payload }) => {
            const d = payload?.[0]?.payload as { label: string; value: number } | undefined;
            if (!active || !d) return null;
            return <TooltipBox title={d.label} rows={[{ label: "تجمعی", value: f.full(d.value, true), color: d.value >= 0 ? c.profit : c.loss }]} />;
          }}
        />
        <Line type="monotone" dataKey="value" stroke={c.primary} strokeWidth={2} dot={false} isAnimationActive={false} />
      </ComposedChart>
    </ChartBox>
  );
}
