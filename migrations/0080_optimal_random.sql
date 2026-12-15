-- Each dropped index is the leading column of another index on the same
-- table, which serves every query the dropped one could.
SET lock_timeout = '30s';--> statement-breakpoint
DROP INDEX IF EXISTS "board_tasks_user_id_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "finance_plan_confirmations_plan_id_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "method_allocations_method_id_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "portfolio_snapshots_portfolio_id_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "price_quotes_asset_id_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "transaction_allocations_transaction_id_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "trip_item_attendees_item_id_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "trip_item_discounts_item_id_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "trip_item_payers_item_id_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "trip_item_stops_item_id_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "user_sports_preferences_user_id_idx";--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "board_tasks_carry_over_idx" ON "board_tasks" USING btree ("user_id","board_date") WHERE "board_tasks"."completed_at" IS NULL AND "board_tasks"."road_path_id" IS NULL AND "board_tasks"."carry_over_declined_at" IS NULL;
