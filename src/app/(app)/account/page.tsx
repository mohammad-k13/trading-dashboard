import { member, uid } from "@/lib/member";
import { db } from "@/lib/db";
import { members, settings } from "@/lib/db/schema";
import { eq, sql } from "drizzle-orm";
import { hashPassword } from "@/lib/password";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

async function manage(data: FormData) {
  "use server";
  const id = await uid();
  if (!id) redirect("/");
  if (data.get("action") === "revoke") {
    await db.update(members).set({ coach: null }).where(eq(members.id, id));
  } else if (id === 1) {
    const target = Number(data.get("target"));
    if (target > 1) {
      await db
        .update(members)
        .set({ enabled: data.get("action") === "enable" ? 1 : 0, revision: sql`revision+1`, coach: null })
        .where(eq(members.id, target));
    } else {
      const username = String(data.get("username") ?? "")
        .trim()
        .toLowerCase();
      const password = String(data.get("password") ?? "");
      if (!/^[a-z0-9_-]{3,32}$/.test(username) || password.length < 10 || password.length > 128) redirect("/account?error=invalid");
      const passwordHash = hashPassword(password);
      const added = await db.transaction(async (tx) => {
        const [user] = await tx.insert(members).values({ username }).onConflictDoNothing().returning();
        if (!user) return false;
        await tx.insert(settings).values({ id: user.id, passwordHash });
        return true;
      });
      if (!added) redirect("/account?error=taken");
    }
  }
  redirect("/account");
}

export default async function Account({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await member();
  if (!user.id) redirect("/");
  const { error } = await searchParams;
  const people = await db
    .select({ id: members.id, username: members.username, enabled: members.enabled, connected: sql<boolean>`coach is not null` })
    .from(members)
    .where(user.id === 1 ? undefined : eq(members.id, user.id))
    .orderBy(members.id);
  const host = (await headers()).get("host");
  return (
    <div className="grid gap-5 max-w-3xl mx-auto">
      <h1 className="font-bold text-xl">حساب من · {user.username}</h1>
      <Card>
        <CardHeader>
          <CardTitle>اتصال مربی ChatGPT</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm">
          <p>
            در ChatGPT یک برنامه با روش OAuth بساز و نشانی زیر را وارد کن. پس از تأیید، مربی می‌تواند موجودی، معاملات تمرینی، دلایل رد سفارش و
            ژورنالت را هنگام درخواست بخواند. امکان خرید و فروش ندارد.
          </p>
          <code dir="ltr" className="select-all bg-muted p-3 rounded-lg break-all">
            https://{host}/mcp
          </code>
          {people.find((p) => p.id === user.id)?.connected && (
            <form action={manage}>
              <Button name="action" value="revoke" variant="outline">
                قطع دسترسی مربی
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
      {user.id === 1 && (
        <Card>
          <CardHeader>
            <CardTitle>مدیریت کاربران</CardTitle>
          </CardHeader>
          <CardContent>
            {people.map((p) => (
              <form key={p.id} action={manage} className="flex gap-3 items-center border-b py-3">
                <b className="grow">{p.username}</b>
                <span>{p.id === 1 ? "مدیر" : p.enabled ? "فعال" : "غیرفعال"}</span>
                <input type="hidden" name="target" value={p.id} />
                {p.id !== 1 && (
                  <Button variant="outline" name="action" value={p.enabled ? "disable" : "enable"}>
                    {p.enabled ? "غیرفعال کن" : "فعال کن"}
                  </Button>
                )}
              </form>
            ))}
            <h2 className="mt-6 mb-2 font-medium">حساب جدید با ۱۰۰ میلیون تومان اعتبار تمرینی</h2>
            <form action={manage} className="grid sm:grid-cols-3 gap-2">
              <Input required name="username" placeholder="نام کاربری انگلیسی" pattern="[a-zA-Z0-9_\-]{3,32}" autoComplete="off" />
              <Input
                required
                name="password"
                type="password"
                placeholder="رمز حداقل ۱۰ کاراکتر"
                minLength={10}
                maxLength={128}
                autoComplete="new-password"
              />
              <Button>ایجاد حساب</Button>
            </form>
            {error && (
              <p role="alert" className="text-loss">
                {error === "taken" ? "این نام قبلاً ثبت شده" : "نام انگلیسی ۳ تا ۳۲ کاراکتر و رمز حداقل ۱۰ کاراکتر وارد کن."}
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
