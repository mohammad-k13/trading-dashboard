import { describe, expect, it, vi } from "vitest";
import { clientId } from "../../src/lib/coach";

describe("OAuth redirect validation", () => {
  it("accepts ChatGPT and Codex loopback callbacks and binds IDs to the full URI", () => {
    vi.stubEnv("AUTH_SECRET", "test-secret-for-oauth-redirects");
    const callback = "http://127.0.0.1:51234/callback";
    expect(clientId(callback)).toBeTruthy();
    expect(clientId(callback + "/" + "a".repeat(64))).toBeTruthy();
    expect(clientId("http://localhost:51234/callback")).toBeTruthy();
    expect(clientId("https://chatgpt.com/connector_platform_oauth_redirect")).toBeTruthy();
    expect(clientId(callback)).not.toBe(clientId("http://127.0.0.1:51235/callback"));
    vi.unstubAllEnvs();
  });
  it("rejects external hosts, credentials, extra paths, and malformed ports", () => {
    for (const uri of [
      "http://127.0.0.1.evil.example:51234/callback",
      "http://127.0.0.1:51234@evil.example/callback",
      "http://localhost:65536/callback",
      "http://localhost:0/callback",
      "http://127.0.0.1:51234/callback?redirect=evil",
      "http://127.0.0.1:51234/callback/../other",
      "https://evil.example/callback",
    ]) expect(clientId(uri)).toBeNull();
  });
});
