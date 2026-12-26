import type { Metadata } from "next";
import { PageHeader } from "@/components/common";
import { ppmToPct } from "@/lib/money";
import { getSettings } from "@/lib/queries";
import { DangerZone, IngestTokenCard, PasswordCard, SettingsForm } from "./forms";

export const metadata: Metadata = { title: "تنظیمات" };

export default async function SettingsPage() {
  const s = await getSettings();
  return (
    <>
      <PageHeader title="تنظیمات" description="قوانین ریسک و کارمزدها. هر تغییر در فعالیت‌ها ثبت می‌شود." />
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <SettingsForm
          initial={{
            startCapitalToman: s.startCapitalToman,
            maxLossPerTradeToman: s.maxLossPerTradeToman,
            maxDailyLossToman: s.maxDailyLossToman,
            maxPositionPct: s.maxPositionPct,
            buyFeePct: ppmToPct(s.buyFeePpm),
            sellFeePct: ppmToPct(s.sellFeePpm),
            currency: s.currency,
          }}
        />
        <div className="grid content-start gap-4">
          <PasswordCard usingEnv={!s.passwordHash} />
          {s.id===1 && <IngestTokenCard rotated={!!s.ingestTokenHash} />}
          <DangerZone />
        </div>
      </div>
    </>
  );
}
