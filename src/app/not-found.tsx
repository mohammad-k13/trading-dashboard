import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center text-center">
      <div>
        <p className="text-5xl font-bold text-muted-foreground">۴۰۴</p>
        <p className="mt-2">این صفحه پیدا نشد.</p>
        <Link href="/" className="mt-4 inline-block text-primary underline">بازگشت به داشبورد</Link>
      </div>
    </main>
  );
}
