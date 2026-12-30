import { ListFilter,ChartNoAxesCombined, Activity, BarChart3, BookOpen, LayoutDashboard, ListOrdered, PlusCircle, Settings, UserRound, Upload } from "lucide-react";

export const NAV = [
  { href: "/", label: "داشبورد", icon: LayoutDashboard, mobile: true },
  { href:"/market",label:"همه نمادها",icon:ChartNoAxesCombined,mobile:false },
  { href:"/strategy",label:"نمادهای فیلترشده",icon:ListFilter,mobile:false },
  { href: "/orders/new", label: "ثبت سفارش", icon: PlusCircle, mobile: true },
  { href: "/orders", label: "سفارش‌ها", icon: ListOrdered, mobile: true },
  { href: "/activity", label: "فعالیت‌ها", icon: Activity, mobile: false },
  { href: "/performance", label: "عملکرد", icon: BarChart3, mobile: true },
  { href: "/journal", label: "ژورنال", icon: BookOpen, mobile: true },
  { href: "/import", label: "ورود و خروج داده", icon: Upload, mobile: false },
  { href:"/account",label:"حساب و مربی",icon:UserRound,mobile:false },
  { href: "/settings", label: "تنظیمات", icon: Settings, mobile: false },
] as const;

export function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/orders") return pathname === "/orders";
  return pathname === href || pathname.startsWith(`${href}/`);
}
