import type { Metadata } from "next";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "ورود" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 grid size-12 place-items-center rounded-xl bg-primary text-primary-foreground">
            <svg viewBox="0 0 32 32" className="size-6" aria-hidden><path d="M5 22l7-7 5 5 10-11" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
          <h1 className="text-xl font-bold">داشبورد معاملات</h1>
          <p className="mt-1 text-sm text-muted-foreground">برای ادامه رمز عبور را وارد کن.</p>
        </div>
        <LoginForm next={next ?? "/"} />
      </div>
    </main>
  );
}
