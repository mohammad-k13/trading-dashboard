import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { members } from "@/lib/db/schema";
import { clientId, origin, scope } from "@/lib/coach";
import { randomToken, sha256 } from "@/lib/password";

export async function POST(req: Request) {
  const f = await req.formData();
  const code = String(f.get("code"));
  const id = clientId(String(f.get("redirect_uri")));
  const invalid = () => Response.json({ error: "invalid_grant" }, { status: 400 });
  if (
    !id ||
    id !== f.get("client_id") ||
    f.get("grant_type") !== "authorization_code" ||
    !(Number(code.split(".")[1]) > Date.now()) ||
    (f.has("resource") && f.get("resource") !== origin(req) + "/mcp")
  )
    return invalid();
  const challenge = createHash("sha256")
    .update(String(f.get("code_verifier")))
    .digest("base64url");
  const digest = sha256([code, id, challenge, origin(req)].join(":"));
  const expires_in = 30 * 86400;
  const token = randomToken() + "." + (Date.now() + expires_in * 1000);
  const [row] = await db
    .update(members)
    .set({ coach: sha256(token) })
    .where(and(eq(members.coach, "code:" + digest), eq(members.enabled, 1)))
    .returning({ id: members.id });
  if (!row) return invalid();
  return Response.json({ access_token: token, token_type: "Bearer", expires_in, scope }, { headers: { "Cache-Control": "no-store" } });
}
