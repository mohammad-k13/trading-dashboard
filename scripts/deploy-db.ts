/**
 * Runs on every Vercel build (npm run vercel-build):
 * 1. applies Drizzle migrations, 2. seeds demo data only when SEED_DEMO=1 AND the database has no orders.
 * Skips cleanly when no database is connected yet, so the first build never fails.
 */
import "dotenv/config";
import { execSync } from "node:child_process";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) {
    console.warn("[deploy-db] DATABASE_URL not set: skipping migrations.");
    return;
  }
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await migrate(drizzle({ client: sql }), { migrationsFolder: "drizzle" });
    console.log("[deploy-db] migrations applied");
    if (process.env.DEMO_MODE === "1" && process.env.SEED_DEMO === "1") {
      const [row] = await sql<{ n: number }[]>`select count(*)::int as n from orders`;
      const n = row?.n ?? 0;
      if (n === 0) {
        console.log("[deploy-db] empty database + SEED_DEMO=1: seeding demo data");
        execSync("npx tsx scripts/seed.ts", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
      } else {
        console.log(`[deploy-db] ${n} orders exist: not seeding`);
      }
    }
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error("[deploy-db] failed", e);
  process.exit(1);
});
