import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const modeEnum = pgEnum("mode", ["paper", "live"]);
export const sideEnum = pgEnum("side", ["buy", "sell"]);
export const orderStatusEnum = pgEnum("order_status", [
  "draft",
  "blocked",
  "approved",
  "sent",
  "filled",
  "partially_filled",
  "cancelled",
  "expired",
]);
export const sourceEnum = pgEnum("source", ["scanner", "signal", "news", "manual"]);
export const verdictEnum = pgEnum("risk_verdict", ["PASS", "BLOCK"]);
export const exitReasonEnum = pgEnum("exit_reason", ["stop", "target", "manual", "time", "other"]);
export const activityTypeEnum = pgEnum("activity_type", [
  "scan",
  "news_check",
  "plan",
  "risk_check",
  "order_created",
  "approval",
  "fill",
  "alert",
  "exit",
  "note",
  "rule_change",
]);
export const emotionEnum = pgEnum("emotion", ["calm", "fomo", "fear", "greedy", "revenge", "bored"]);
export const currencyEnum = pgEnum("currency", ["toman", "rial"]);

/** Money in Toman is stored as bigint (number mode: safe up to 9e15). Prices are Rial. */
const toman = (name: string) => bigint(name, { mode: "number" });
const rial = (name: string) => bigint(name, { mode: "number" });

export type RiskReason = { code: string; level: "block" | "warn" | "ok"; message: string };

export const orders = pgTable(
  "orders",
  {
    owner: integer("owner").notNull().default(0),
    id: serial("id").primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    mode: modeEnum("mode").notNull(),
    symbol: text("symbol").notNull(),
    companyName: text("company_name"),
    side: sideEnum("side").notNull(),
    qty: integer("qty").notNull(),
    priceRial: rial("price_rial").notNull(),
    stopRial: rial("stop_rial"),
    targetRial: rial("target_rial"),
    status: orderStatusEnum("status").notNull().default("draft"),
    source: sourceEnum("source").notNull().default("manual"),
    setupTags: text("setup_tags").array().notNull().default([]),
    riskVerdict: verdictEnum("risk_verdict"),
    riskReasons: jsonb("risk_reasons").$type<RiskReason[]>().notNull().default([]),
    plannedRiskToman: toman("planned_risk_toman"),
    plannedRewardToman: toman("planned_reward_toman"),
    rrPlanned: real("rr_planned"),
    note: text("note"),
    externalId: text("external_id"),
  },
  (t) => [
    uniqueIndex("orders_external_id_uq").on(t.externalId),
    index("orders_mode_created_idx").on(t.mode, t.createdAt),
    index("orders_symbol_idx").on(t.symbol),
  ],
);

export const fills = pgTable(
  "fills",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    filledAt: timestamp("filled_at", { withTimezone: true }).notNull().defaultNow(),
    qty: integer("qty").notNull(),
    priceRial: rial("price_rial").notNull(),
    feeToman: toman("fee_toman").notNull().default(0),
    externalId: text("external_id"),
  },
  (t) => [uniqueIndex("fills_external_id_uq").on(t.externalId), index("fills_order_idx").on(t.orderId)],
);

export const trades = pgTable(
  "trades",
  {
    owner: integer("owner").notNull().default(0),
    id: serial("id").primaryKey(),
    mode: modeEnum("mode").notNull(),
    symbol: text("symbol").notNull(),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }).notNull(),
    qty: integer("qty").notNull(),
    entryAvgRial: rial("entry_avg_rial").notNull(),
    exitAvgRial: rial("exit_avg_rial").notNull(),
    feesToman: toman("fees_toman").notNull().default(0),
    pnlToman: toman("pnl_toman").notNull(),
    pnlPct: real("pnl_pct").notNull(),
    rMultiple: real("r_multiple"),
    exitReason: exitReasonEnum("exit_reason").notNull().default("other"),
    plannedStopRial: rial("planned_stop_rial"),
    plannedTargetRial: rial("planned_target_rial"),
    followedPlan: boolean("followed_plan"),
    holdingSessions: integer("holding_sessions"),
    setupTags: text("setup_tags").array().notNull().default([]),
    source: sourceEnum("source").notNull().default("manual"),
    /** The buy order this round trip closed (null for ingested trades). */
    entryOrderId: integer("entry_order_id").references(() => orders.id, { onDelete: "set null" }),
    externalId: text("external_id"),
  },
  (t) => [
    uniqueIndex("trades_external_id_uq").on(t.externalId),
    index("trades_mode_closed_idx").on(t.mode, t.closedAt),
  ],
);

export const equitySnapshots = pgTable(
  "equity_snapshots",
  {
    owner: integer("owner").notNull().default(0),
    id: serial("id").primaryKey(),
    ts: timestamp("ts", { withTimezone: true }).notNull(),
    mode: modeEnum("mode").notNull(),
    equityToman: toman("equity_toman").notNull(),
    cashToman: toman("cash_toman"),
  },
  (t) => [uniqueIndex("equity_ts_mode_uq").on(t.ts, t.mode)],
);

export const activities = pgTable(
  "activities",
  {
    owner: integer("owner").notNull().default(0),
    id: serial("id").primaryKey(),
    ts: timestamp("ts", { withTimezone: true }).notNull().defaultNow(),
    mode: modeEnum("mode").notNull(),
    type: activityTypeEnum("type").notNull(),
    symbol: text("symbol"),
    title: text("title").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    externalId: text("external_id"),
  },
  (t) => [uniqueIndex("activities_external_id_uq").on(t.externalId), index("activities_ts_idx").on(t.ts)],
);

export const journal = pgTable("journal", {
  tradeId: integer("trade_id")
    .primaryKey()
    .references(() => trades.id, { onDelete: "cascade" }),
  emotion: emotionEnum("emotion"),
  mistakes: text("mistakes").array().notNull().default([]),
  lesson: text("lesson"),
  rating: smallint("rating"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  startCapitalToman: toman("start_capital_toman").notNull().default(100_000_000),
  maxLossPerTradeToman: toman("max_loss_per_trade_toman").notNull().default(5_000_000),
  maxDailyLossToman: toman("max_daily_loss_toman").notNull().default(10_000_000),
  maxPositionPct: real("max_position_pct").notNull().default(20),
  /** Fee rates in parts per million: 3712 = 0.3712% */
  buyFeePpm: integer("buy_fee_ppm").notNull().default(3712),
  sellFeePpm: integer("sell_fee_ppm").notNull().default(8800),
  currency: currencyEnum("currency").notNull().default("toman"),
  /** Overrides ADMIN_PASSWORD_HASH once the password is changed in the UI. */
  passwordHash: text("password_hash"),
  /** sha256 of the rotated ingest token; overrides INGEST_TOKEN once set. */
  ingestTokenHash: text("ingest_token_hash"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const MISTAKES = [
  "moved_stop",
  "no_stop",
  "oversized",
  "chased",
  "early_exit",
  "late_exit",
  "ignored_news",
  "broke_rules",
] as const;
export type Mistake = (typeof MISTAKES)[number];

export type Order = typeof orders.$inferSelect;
export type Fill = typeof fills.$inferSelect;
export type Trade = typeof trades.$inferSelect;
export type Activity = typeof activities.$inferSelect;
export type JournalEntry = typeof journal.$inferSelect;
export type Settings = typeof settings.$inferSelect;
export type EquitySnapshot = typeof equitySnapshots.$inferSelect;
export type Mode = (typeof modeEnum.enumValues)[number];
export type OrderStatus = (typeof orderStatusEnum.enumValues)[number];
export type Source = (typeof sourceEnum.enumValues)[number];
export type ExitReason = (typeof exitReasonEnum.enumValues)[number];
export type ActivityType = (typeof activityTypeEnum.enumValues)[number];
export type Emotion = (typeof emotionEnum.enumValues)[number];

export const members = pgTable("members", {
  id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
  username: text("username").notNull().unique(),
  enabled: integer("enabled").notNull().default(1),
  revision: integer("revision").notNull().default(1),
  coach: text("coach").unique(),
});
