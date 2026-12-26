import { createHmac } from "node:crypto";
export function clientId(uri: string) {
  if (typeof uri !== "string") return null;
  const chatgpt = /^https:\/\/chatgpt\.com\/(connector_platform_oauth_redirect|connector\/oauth\/[a-zA-Z0-9_-]+)$/.test(uri);
  // Codex binds an ephemeral loopback listener, optionally with a callback ID.
  const loopback = /^http:\/\/(?:127\.0\.0\.1|localhost):([1-9][0-9]{0,4})\/callback(?:\/[a-f0-9]{64})?$/.exec(uri);
  if (!chatgpt && !(loopback && Number(loopback[1]) <= 65535)) return null;
  return createHmac("sha256", process.env.AUTH_SECRET!)
    .update("chatgpt-client:" + uri)
    .digest("hex");
}
export const scope = "portfolio.read";
export const origin = (req: Request) => new URL(req.url).origin;
