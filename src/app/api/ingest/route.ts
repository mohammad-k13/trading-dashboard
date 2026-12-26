import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { ingest } from "@/lib/ingest";
import { safeEqual, sha256 } from "@/lib/password";
import {db} from "@/lib/db";
import {eq} from "drizzle-orm";
import {settings} from "@/lib/db/schema";
import { feesOf } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/ingest — Authorization: Bearer <INGEST_TOKEN>. Idempotent upsert by external_id. */
export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const [s] = await db.select().from(settings).where(eq(settings.id,1));
  if(!s) return new Response(null,{status:503});
  const valid = token && (s.ingestTokenHash ? safeEqual(sha256(token), s.ingestTokenHash) : !!process.env.INGEST_TOKEN && safeEqual(token, process.env.INGEST_TOKEN));
  if (!valid) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  try {
    if((body as {mode?:string})?.mode!=="live") return NextResponse.json({error:"Archive only"},{status:403});
    const result = await ingest(body as never, feesOf(s));
    revalidatePath("/", "layout");
    const hasErrors = Object.values(result).some((c) => c.errors.length);
    return NextResponse.json({ ok: !hasErrors, result }, { status: hasErrors ? 207 : 200 });
  } catch (e) {
    if (e instanceof ZodError) return NextResponse.json({ error: "validation failed", issues: e.issues }, { status: 422 });
    console.error("ingest failed", e);
    return NextResponse.json({ error: "ingest failed" }, { status: 500 });
  }
}
