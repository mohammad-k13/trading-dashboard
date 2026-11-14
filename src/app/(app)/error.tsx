"use client";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="grid place-items-center gap-3 py-20 text-center">
      <h1 className="text-lg font-semibold">مشکلی پیش آمد</h1>
      <p className="max-w-md text-sm text-muted-foreground">{error.message.includes("DATABASE_URL") || error.message.includes("ECONNREFUSED") ? "اتصال به پایگاه داده برقرار نشد. DATABASE_URL را بررسی کن." : "صفحه بارگذاری نشد. دوباره امتحان کن."}</p>
      <Button onClick={reset}>تلاش دوباره</Button>
    </div>
  );
}
