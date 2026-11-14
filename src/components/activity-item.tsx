import { AlertTriangle, ArrowLeftRight, CheckCircle2, ClipboardList, FileText, LogOut, Newspaper, Radar, Settings2, ShieldCheck, ShoppingCart, type LucideIcon } from "lucide-react";
import type { Activity, ActivityType } from "@/lib/db/schema";
import { fmtTime } from "@/lib/jalali";
import { ACTIVITY_LABEL, MODE_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

export const ACTIVITY_STYLE: Record<ActivityType, { icon: LucideIcon; className: string }> = {
  scan: { icon: Radar, className: "bg-accent text-accent-foreground" },
  news_check: { icon: Newspaper, className: "bg-accent text-accent-foreground" },
  plan: { icon: ClipboardList, className: "bg-muted text-foreground" },
  risk_check: { icon: ShieldCheck, className: "bg-warn-soft text-warn" },
  order_created: { icon: ShoppingCart, className: "bg-muted text-foreground" },
  approval: { icon: CheckCircle2, className: "bg-profit-soft text-profit" },
  fill: { icon: ArrowLeftRight, className: "bg-profit-soft text-profit" },
  alert: { icon: AlertTriangle, className: "bg-loss-soft text-loss" },
  exit: { icon: LogOut, className: "bg-muted text-foreground" },
  note: { icon: FileText, className: "bg-muted text-muted-foreground" },
  rule_change: { icon: Settings2, className: "bg-warn-soft text-warn" },
};

export function ActivityItem({ a, showMode = false, withTime = true }: { a: Activity; showMode?: boolean; withTime?: boolean }) {
  const s = ACTIVITY_STYLE[a.type];
  const Icon = s.icon;
  const pnl = typeof a.payload.pnlToman === "number" ? a.payload.pnlToman : null;
  return (
    <div className="flex items-start gap-3">
      <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-full", s.className)} title={ACTIVITY_LABEL[a.type]}>
        <Icon className="size-4" aria-hidden />
        <span className="sr-only">{ACTIVITY_LABEL[a.type]}</span>
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm leading-6", pnl !== null && (pnl >= 0 ? "text-profit" : "text-loss"))}>{a.title}</p>
        <p className="text-xs text-muted-foreground">
          {ACTIVITY_LABEL[a.type]}
          {withTime ? <>، <bdi className="num">{fmtTime(a.ts)}</bdi></> : null}
          {showMode ? <>، {MODE_LABEL[a.mode]}</> : null}
        </p>
      </div>
    </div>
  );
}
