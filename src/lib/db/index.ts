import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { pgClient?: ReturnType<typeof postgres> };

// postgres() connects lazily on the first query, so importing this at build time is safe.
const sql =
  globalForDb.pgClient ??
  postgres(process.env.DATABASE_URL ?? "postgres://localhost:5432/missing_database_url", {
    max: process.env.VERCEL ? 1 : 5,
    prepare: false,
  });
if (process.env.NODE_ENV !== "production") globalForDb.pgClient = sql;

export const db = drizzle({ client: sql, schema });
export type DB = typeof db;
export { schema, sql };
