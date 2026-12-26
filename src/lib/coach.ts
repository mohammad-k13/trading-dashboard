import { createHmac } from "node:crypto";
export function clientId(uri: string) {
  if (!/^https:\/\/chatgpt\.com\/(connector_platform_oauth_redirect|connector\/oauth\/[a-zA-Z0-9_-]+)$/.test(uri)) return null;
  return createHmac("sha256", process.env.AUTH_SECRET!)
    .update("chatgpt-client:" + uri)
    .digest("hex");
}
export const scope = "portfolio.read";
export const origin = (req: Request) => new URL(req.url).origin;
