CREATE TYPE "public"."activity_type" AS ENUM('scan', 'news_check', 'plan', 'risk_check', 'order_created', 'approval', 'fill', 'alert', 'exit', 'note', 'rule_change');--> statement-breakpoint
CREATE TYPE "public"."currency" AS ENUM('toman', 'rial');--> statement-breakpoint
CREATE TYPE "public"."emotion" AS ENUM('calm', 'fomo', 'fear', 'greedy', 'revenge', 'bored');--> statement-breakpoint
CREATE TYPE "public"."exit_reason" AS ENUM('stop', 'target', 'manual', 'time', 'other');--> statement-breakpoint
CREATE TYPE "public"."mode" AS ENUM('paper', 'live');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('draft', 'blocked', 'approved', 'sent', 'filled', 'partially_filled', 'cancelled', 'expired');--> statement-breakpoint
CREATE TYPE "public"."side" AS ENUM('buy', 'sell');--> statement-breakpoint
CREATE TYPE "public"."source" AS ENUM('scanner', 'signal', 'news', 'manual');--> statement-breakpoint
CREATE TYPE "public"."risk_verdict" AS ENUM('PASS', 'BLOCK');--> statement-breakpoint
CREATE TABLE "activities" (
	"id" serial PRIMARY KEY NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL,
	"mode" "mode" NOT NULL,
	"type" "activity_type" NOT NULL,
	"symbol" text,
	"title" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"external_id" text
);
--> statement-breakpoint
CREATE TABLE "equity_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"mode" "mode" NOT NULL,
	"equity_toman" bigint NOT NULL,
	"cash_toman" bigint
);
--> statement-breakpoint
CREATE TABLE "fills" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL,
	"filled_at" timestamp with time zone DEFAULT now() NOT NULL,
	"qty" integer NOT NULL,
	"price_rial" bigint NOT NULL,
	"fee_toman" bigint DEFAULT 0 NOT NULL,
	"external_id" text
);
--> statement-breakpoint
CREATE TABLE "journal" (
	"trade_id" integer PRIMARY KEY NOT NULL,
	"emotion" "emotion",
	"mistakes" text[] DEFAULT '{}' NOT NULL,
	"lesson" text,
	"rating" smallint,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"mode" "mode" NOT NULL,
	"symbol" text NOT NULL,
	"company_name" text,
	"side" "side" NOT NULL,
	"qty" integer NOT NULL,
	"price_rial" bigint NOT NULL,
	"stop_rial" bigint,
	"target_rial" bigint,
	"status" "order_status" DEFAULT 'draft' NOT NULL,
	"source" "source" DEFAULT 'manual' NOT NULL,
	"setup_tags" text[] DEFAULT '{}' NOT NULL,
	"risk_verdict" "risk_verdict",
	"risk_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"planned_risk_toman" bigint,
	"planned_reward_toman" bigint,
	"rr_planned" real,
	"note" text,
	"external_id" text
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"start_capital_toman" bigint DEFAULT 500000000 NOT NULL,
	"max_loss_per_trade_toman" bigint DEFAULT 5000000 NOT NULL,
	"max_daily_loss_toman" bigint DEFAULT 10000000 NOT NULL,
	"max_position_pct" real DEFAULT 20 NOT NULL,
	"buy_fee_ppm" integer DEFAULT 3712 NOT NULL,
	"sell_fee_ppm" integer DEFAULT 8800 NOT NULL,
	"currency" "currency" DEFAULT 'toman' NOT NULL,
	"password_hash" text,
	"ingest_token_hash" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"id" serial PRIMARY KEY NOT NULL,
	"mode" "mode" NOT NULL,
	"symbol" text NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone NOT NULL,
	"qty" integer NOT NULL,
	"entry_avg_rial" bigint NOT NULL,
	"exit_avg_rial" bigint NOT NULL,
	"fees_toman" bigint DEFAULT 0 NOT NULL,
	"pnl_toman" bigint NOT NULL,
	"pnl_pct" real NOT NULL,
	"r_multiple" real,
	"exit_reason" "exit_reason" DEFAULT 'other' NOT NULL,
	"planned_stop_rial" bigint,
	"planned_target_rial" bigint,
	"followed_plan" boolean,
	"holding_sessions" integer,
	"setup_tags" text[] DEFAULT '{}' NOT NULL,
	"source" "source" DEFAULT 'manual' NOT NULL,
	"entry_order_id" integer,
	"external_id" text
);
--> statement-breakpoint
ALTER TABLE "fills" ADD CONSTRAINT "fills_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal" ADD CONSTRAINT "journal_trade_id_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."trades"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_entry_order_id_orders_id_fk" FOREIGN KEY ("entry_order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "activities_external_id_uq" ON "activities" USING btree ("external_id");--> statement-breakpoint
CREATE INDEX "activities_ts_idx" ON "activities" USING btree ("ts");--> statement-breakpoint
CREATE UNIQUE INDEX "equity_ts_mode_uq" ON "equity_snapshots" USING btree ("ts","mode");--> statement-breakpoint
CREATE UNIQUE INDEX "fills_external_id_uq" ON "fills" USING btree ("external_id");--> statement-breakpoint
CREATE INDEX "fills_order_idx" ON "fills" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_external_id_uq" ON "orders" USING btree ("external_id");--> statement-breakpoint
CREATE INDEX "orders_mode_created_idx" ON "orders" USING btree ("mode","created_at");--> statement-breakpoint
CREATE INDEX "orders_symbol_idx" ON "orders" USING btree ("symbol");--> statement-breakpoint
CREATE UNIQUE INDEX "trades_external_id_uq" ON "trades" USING btree ("external_id");--> statement-breakpoint
CREATE INDEX "trades_mode_closed_idx" ON "trades" USING btree ("mode","closed_at");