import { asc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { activities, equitySnapshots, fills, journal, orders, settings, trades } from "@/lib/db/schema";
import { toCsv } from "@/lib/csv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TABLES = { orders, fills, trades, equity: equitySnapshots, activities, journal } as const;
type TableName = keyof typeof TABLES;

/** GET /api/export?format=json  |  ?format=csv&table=trades (session-protected) */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const format = url.searchParams.get("format") ?? "json";
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === "csv") {
    const table = (url.searchParams.get("table") ?? "trades") as TableName;
    if (!(table in TABLES)) return NextResponse.json({ error: "unknown table" }, { status: 400 });
    const rows = (await db.select().from(TABLES[table])) as Record<string, unknown>[];
    // BOM so Excel opens Persian text correctly
    return new NextResponse("﻿" + toCsv(rows), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${table}-${stamp}.csv"` },
    });
  }
  const [o, f, t, e, a, j, s] = await Promise.all([
    db.select().from(orders).orderBy(asc(orders.id)),
    db.select().from(fills).orderBy(asc(fills.id)),
    db.select().from(trades).orderBy(asc(trades.id)),
    db.select().from(equitySnapshots).orderBy(asc(equitySnapshots.ts)),
    db.select().from(activities).orderBy(asc(activities.ts)),
    db.select().from(journal),
    db.select().from(settings),
  ]);
  const safeSettings = s.map((row) => ({ ...row, passwordHash: undefined, ingestTokenHash: undefined }));
  return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), orders: o, fills: f, trades: t, equity: e, activities: a, journal: j, settings: safeSettings }, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="trading-export-${stamp}.json"` },
  });
}
