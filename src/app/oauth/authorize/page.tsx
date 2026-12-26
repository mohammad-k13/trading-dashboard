import Link from "next/link";
import { member } from "@/lib/member";
import { db } from "@/lib/db";
import { members } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { clientId, scope } from "@/lib/coach";
import { randomToken, sha256 } from "@/lib/password";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { Button } from "@/components/ui/button";
export default async function Authorize({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const p = await searchParams;
  const user = await member();
  const h = await headers();
  const issuer = (h.get("x-forwarded-proto") ?? "https") + "://" + h.get("host");
  if (
    !user.id ||
    !p.client_id ||
    clientId(p.redirect_uri!) !== p.client_id ||
    p.response_type !== "code" ||
    p.code_challenge_method !== "S256" ||
    !/^[-_a-zA-Z0-9]{43}$/.test(p.code_challenge ?? "") ||
    (p.resource && p.resource !== issuer + "/mcp") ||
    (p.scope && p.scope !== scope)
  )
    return <p>درخواست اتصال معتبر نیست.</p>;
  async function approve() {
    "use server";
    if ((await member()).id !== user.id) redirect("/");
    const code = randomToken() + "." + (Date.now() + 180000);

    const digest = sha256([code, p.client_id, p.code_challenge, issuer].join(":"));
    await db
      .update(members)
      .set({ coach: "code:" + digest })
      .where(eq(members.id, user.id));
    const url = new URL(p.redirect_uri!);
    url.searchParams.set("code", code);
    url.searchParams.set("state", p.state ?? "");
    url.searchParams.set("iss", issuer);
    redirect(url.href);
  }
  return (
    <form action={approve} className="max-w-md mx-auto my-20 p-6 grid gap-5 rounded-xl border bg-card">
      <h1 className="font-bold">اتصال حساب {user.username} به ChatGPT</h1>
      <p>
        اجازه می‌دهی ChatGPT تا ۳۰ روز موجودی، سفارش‌ها، معاملات تمرینی و یادداشت‌های ژورنال تو را بخواند؟ این اتصال جای اتصال قبلی را می‌گیرد.
        از بخش حساب و مربی می‌توانی آن را قطع کنی.
      </p>
      <Button>اجازه دسترسی فقط خواندنی</Button>
      <Link href="/">انصراف</Link>
    </form>
  );
}
