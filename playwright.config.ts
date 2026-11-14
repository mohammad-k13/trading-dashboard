import { defineConfig, devices } from "@playwright/test";
import { randomBytes, scryptSync } from "node:crypto";
import "dotenv/config";

/**
 * Smoke test against a disposable database: E2E_DATABASE_URL is migrated and re-seeded (wiped!).
 * Run `npm run build` first; the test server is `next start`.
 */
const dbUrl = process.env.E2E_DATABASE_URL;
if (!dbUrl) throw new Error("Set E2E_DATABASE_URL to a disposable database (it will be wiped and seeded).");

export const E2E_PASSWORD = "e2e-password-123";
const salt = randomBytes(16);
const hash = `scrypt:${salt.toString("hex")}:${scryptSync(E2E_PASSWORD, salt, 64).toString("hex")}`;
const PORT = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}`, locale: "fa-IR", timezoneId: "Asia/Tehran", trace: "off" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: dbUrl,
      AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret",
      ADMIN_PASSWORD_HASH: hash,
      INGEST_TOKEN: "e2e-ingest-token",
      NODE_ENV: "production",
    },
  },
});
