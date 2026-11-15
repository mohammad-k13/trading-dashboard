import { CurrencyProvider } from "@/components/money";
import { BottomNav, Header, Sidebar } from "@/components/shell";
import { isDemo } from "@/lib/demo";
import { getModeFilter } from "@/lib/mode";
import { getSettings } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [mode, s] = await Promise.all([getModeFilter(), getSettings()]);
  return (
    <CurrencyProvider currency={s.currency}>
      <div className="flex min-h-dvh">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Header mode={mode} demo={isDemo()} />
          <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pt-5 pb-24 md:px-6 md:pb-10">{children}</main>
        </div>
      </div>
      <BottomNav />
    </CurrencyProvider>
  );
}
