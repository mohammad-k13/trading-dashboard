import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { members } from "./db/schema";
import { identity, SESSION_COOKIE } from "./session";
import { isDemo } from "./demo";

export const member = cache(async () => {
  if (isDemo()) return { id: 0, username: "نمایش عمومی" };
  const session = await identity((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) redirect("/login");
  const [user] = await db.select().from(members).where(eq(members.id, session.id));
  if (!user?.enabled || user.revision !== session.revision) redirect("/login");
  return { id: user.id, username: user.username };
});
export async function uid() {
  return (await member()).id;
}
