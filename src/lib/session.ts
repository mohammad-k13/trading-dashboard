import { SignJWT, jwtVerify } from "jose";

/** Edge-safe session helpers (used by middleware and server code). */
export const SESSION_COOKIE = "td_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14;

function key() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) throw new Error("AUTH_SECRET must be set (16+ chars)");
  return new TextEncoder().encode(secret);
}

export async function signSession(id = 1, revision = 1): Promise<string> {
  return new SignJWT({ sub: String(id), revision })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(key());
}

export async function identity(token: string | undefined) {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return payload.sub && typeof payload.revision === "number" ? {id:Number(payload.sub),revision:payload.revision} : false;
  } catch {
    return false;
  }
}

export async function verifySession(token: string | undefined) { return !!(await identity(token)); }
