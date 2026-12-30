import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

/** Everything is private except the login page and the token-authenticated ingest API. */
const PUBLIC = ["/api/market-feed","/.well-known","/oauth/register","/oauth/token","/mcp","/login", "/api/ingest", "/api/health"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // Public read-only showcase: no login; writes are refused server-side, ingest/export are closed below.
  if (process.env.DEMO_MODE === "1") {
    if (pathname.startsWith("/mcp") || pathname.startsWith("/oauth") || pathname.startsWith("/api/ingest") || pathname.startsWith("/api/export")) return NextResponse.json({ error: "disabled in demo" }, { status: 403 });
    if (pathname === "/login") return NextResponse.redirect(new URL("/", req.url));
    return NextResponse.next();
  }
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();
  const ok = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (ok) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|fonts/).*)"],
};
