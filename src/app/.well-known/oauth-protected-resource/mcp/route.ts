import { origin, scope } from "@/lib/coach";
export function GET(req: Request) {
  return Response.json({ resource: origin(req) + "/mcp", authorization_servers: [origin(req)], scopes_supported: [scope] });
}
