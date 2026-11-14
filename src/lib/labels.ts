import type { ActivityType, Emotion, ExitReason, Mistake, Mode, OrderStatus, Source } from "./db/schema";

export const MODE_LABEL: Record<Mode, string> = { paper: "آزمایشی", live: "واقعی" };

export const SIDE_LABEL = { buy: "خرید", sell: "فروش" } as const;

export const STATUS_LABEL: Record<OrderStatus, string> = {
  draft: "پیش‌نویس",
  blocked: "مسدود",
  approved: "تأییدشده",
  sent: "ارسال‌شده",
  filled: "اجراشده",
  partially_filled: "اجرای ناقص",
  cancelled: "لغوشده",
  expired: "منقضی",
};

export const SOURCE_LABEL: Record<Source, string> = {
  scanner: "اسکنر",
  signal: "سیگنال تلگرام",
  news: "خبر",
  manual: "دستی",
};

export const EXIT_LABEL: Record<ExitReason, string> = {
  stop: "حد ضرر",
  target: "حد سود",
  manual: "دستی",
  time: "زمانی",
  other: "سایر",
};

export const ACTIVITY_LABEL: Record<ActivityType, string> = {
  scan: "اسکن",
  news_check: "بررسی خبر",
  plan: "برنامه",
  risk_check: "کنترل ریسک",
  order_created: "ثبت سفارش",
  approval: "تأیید",
  fill: "اجرا",
  alert: "هشدار",
  exit: "خروج",
  note: "یادداشت",
  rule_change: "تغییر قانون",
};

export const EMOTION_LABEL: Record<Emotion, string> = {
  calm: "آرام",
  fomo: "ترس از جاماندن",
  fear: "ترس",
  greedy: "طمع",
  revenge: "انتقام",
  bored: "بی‌حوصلگی",
};

export const MISTAKE_LABEL: Record<Mistake, string> = {
  moved_stop: "جابه‌جایی حد ضرر",
  no_stop: "بدون حد ضرر",
  oversized: "حجم بیش از حد",
  chased: "دنبال‌کردن قیمت",
  early_exit: "خروج زودهنگام",
  late_exit: "خروج دیرهنگام",
  ignored_news: "نادیده‌گرفتن خبر",
  broke_rules: "زیر پا گذاشتن قوانین",
};

/** Phrase used inside a sentence: «…از معاملاتی بود که حد ضرر جابه‌جا شد». */
export const MISTAKE_CLAUSE: Record<Mistake, string> = {
  moved_stop: "حد ضرر جابه‌جا شد",
  no_stop: "حد ضرر نداشتند",
  oversized: "حجمشان بیش از حد بود",
  chased: "قیمت را دنبال کردی",
  early_exit: "زود خارج شدی",
  late_exit: "دیر خارج شدی",
  ignored_news: "خبر را نادیده گرفتی",
  broke_rules: "قوانینت را زیر پا گذاشتی",
};

export function label<T extends string>(map: Record<T, string>, key: string): string {
  return (map as Record<string, string>)[key] ?? key;
}
