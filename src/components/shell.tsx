"use client";
import { LogOut, Menu, Moon, PanelRightClose, PanelRightOpen, Sun, TrendingUp } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState, useTransition } from "react";
import { logoutAction, setModeAction } from "@/app/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { fmtJalaliLong, fmtTime } from "@/lib/jalali";
import { isMarketOpen } from "@/lib/market";
import type { ModeFilter } from "@/lib/mode";
import { cn } from "@/lib/utils";
import { NAV, isActive } from "./nav";

function NavLinks({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="grid gap-1" aria-label="ناوبری اصلی">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            title={collapsed ? label : undefined}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
              active ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              collapsed && "justify-center px-2",
            )}
          >
            <Icon className="size-[18px] shrink-0" aria-hidden />
            {collapsed ? <span className="sr-only">{label}</span> : label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand({ collapsed }: { collapsed?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2 px-2 font-bold">
      <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground"><TrendingUp className="size-4" aria-hidden /></span>
      {collapsed ? <span className="sr-only">داشبورد معاملات</span> : <span>داشبورد معاملات</span>}
    </Link>
  );
}

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try { setCollapsed(localStorage.getItem("td_sidebar") === "1"); } catch {}
  }, []);
  const toggle = () => {
    setCollapsed((c) => {
      try { localStorage.setItem("td_sidebar", c ? "0" : "1"); } catch {}
      return !c;
    });
  };
  return (
    <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-e bg-card/60 py-4 md:flex", collapsed ? "w-16 px-2" : "w-60 px-3")}>
      <div className={cn("mb-6 flex items-center", collapsed ? "justify-center" : "justify-between")}>
        {!collapsed && <Brand />}
        <Button variant="ghost" size="icon" onClick={toggle} aria-label={collapsed ? "باز کردن منو" : "جمع کردن منو"}>
          {collapsed ? <PanelRightOpen /> : <PanelRightClose />}
        </Button>
      </div>
      <NavLinks collapsed={collapsed} />
      <form action={logoutAction} className="mt-auto">
        <Button variant="ghost" className={cn("w-full text-muted-foreground", collapsed ? "justify-center px-2" : "justify-start")} type="submit">
          <LogOut aria-hidden />
          {collapsed ? <span className="sr-only">خروج</span> : "خروج"}
        </Button>
      </form>
    </aside>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="ناوبری پایین" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      {NAV.filter((n) => n.mobile).map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn("flex flex-col items-center gap-0.5 py-2 text-[11px]", active ? "font-semibold text-primary" : "text-muted-foreground")}>
            <Icon className="size-5" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

const MODES: { value: ModeFilter; label: string }[] = [
  { value: "paper", label: "آزمایشی" },
  { value: "live", label: "واقعی" },
  { value: "all", label: "همه" },
];

export function ModeSwitch({ mode }: { mode: ModeFilter }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div role="radiogroup" aria-label="حالت حساب" className={cn("inline-flex rounded-md border bg-muted p-0.5 text-xs", pending && "opacity-60")}>
      {MODES.map((m) => (
        <button
          key={m.value}
          type="button"
          role="radio"
          aria-checked={mode === m.value}
          onClick={() => start(async () => { await setModeAction(m.value); router.refresh(); })}
          className={cn(
            "cursor-pointer rounded-[5px] px-2.5 py-1 font-medium transition-colors",
            mode === m.value ? (m.value === "live" ? "bg-loss text-white" : "bg-card shadow-sm") : "text-muted-foreground hover:text-foreground",
          )}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  if (!now) return <span className="h-5 w-40" />;
  const open = isMarketOpen(now);
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="hidden sm:inline">{fmtJalaliLong(now, true)}</span>
      <bdi className="num">{fmtTime(now)}</bdi>
      <Badge variant={open ? "profit" : "default"}>
        <span className={cn("size-1.5 rounded-full", open ? "bg-profit" : "bg-muted-foreground")} aria-hidden />
        {open ? "بازار باز" : "بازار بسته"}
      </Badge>
    </div>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dark = mounted && resolvedTheme === "dark";
  return (
    <Button variant="ghost" size="icon" onClick={() => setTheme(dark ? "light" : "dark")} aria-label={dark ? "تم روشن" : "تم تیره"}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}

export function Header({ mode, demo = false }: { mode: ModeFilter; demo?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
      <div className="flex h-14 items-center gap-3 px-4 md:px-6">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="md:hidden" aria-label="منو"><Menu /></Button>
          </SheetTrigger>
          <SheetContent title="منو" side="start" className="max-w-72">
            <NavLinks onNavigate={() => setOpen(false)} />
            <form action={logoutAction} className="mt-6"><Button variant="outline" className="w-full" type="submit"><LogOut />خروج</Button></form>
          </SheetContent>
        </Sheet>
        <ModeSwitch mode={mode} />
        <div className="ms-auto flex items-center gap-2">
          <Clock />
          <ThemeToggle />
        </div>
      </div>
      {demo ? (
        <p className="border-t bg-accent px-4 py-1.5 text-center text-xs text-accent-foreground md:px-6" role="status" data-testid="demo-banner">
          نسخه‌ی نمایشی با <b>داده‌های ساختگی</b> (نه نتایج معاملاتی واقعی)؛ فقط‌خواندنی. کد: <bdi dir="ltr" className="font-medium">github.com/mohammad-k13/trading-dashboard</bdi>
        </p>
      ) : null}
      {mode === "all" ? (
        <p className="border-t bg-warn-soft px-4 py-1.5 text-center text-xs text-warn md:px-6" role="status">
          داده‌های آزمایشی و واقعی با هم نمایش داده می‌شوند. برای سرمایه و منحنی سرمایه از معاملات استفاده می‌شود.
        </p>
      ) : mode === "live" ? (
        <p className="sr-only" role="status">حالت واقعی</p>
      ) : null}
    </header>
  );
}
