import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}

export function Kpi({ label, value, sub, icon: Icon, className }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: LucideIcon; className?: string }) {
  return (
    <Card className={cn("p-4", className)}>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{label}</span>
        {Icon ? <Icon className="size-4 opacity-60" aria-hidden /> : null}
      </div>
      <div className="mt-2 text-lg font-bold leading-tight sm:text-xl">{value}</div>
      {sub ? <div className="mt-1 text-xs text-muted-foreground">{sub}</div> : null}
    </Card>
  );
}

export function EmptyState({ title, description, href, cta, icon: Icon }: { title: string; description?: string; href?: string; cta?: string; icon?: LucideIcon }) {
  return (
    <div className="grid place-items-center gap-2 px-4 py-10 text-center">
      {Icon ? <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground"><Icon className="size-5" aria-hidden /></span> : null}
      <p className="font-medium">{title}</p>
      {description ? <p className="max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      {href && cta ? <Button asChild size="sm" className="mt-2"><Link href={href}>{cta}</Link></Button> : null}
    </div>
  );
}
