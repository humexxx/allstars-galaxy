-- Every table here is small, but SET NOT NULL and the new foreign key need a
-- lock no reader may hold: wait for it instead of failing on the first try,
-- and give up rather than queue behind a long one.
SET statement_timeout = 0;--> statement-breakpoint
SET lock_timeout = '30s';--> statement-breakpoint
ALTER TABLE "app_state" ALTER COLUMN "updated_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "board_columns" ALTER COLUMN "created_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "board_columns" ALTER COLUMN "updated_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "board_tasks" ALTER COLUMN "created_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "board_tasks" ALTER COLUMN "updated_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "investment_methods" ALTER COLUMN "created_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "portfolio_snapshots" ALTER COLUMN "created_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "portfolios" ALTER COLUMN "created_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "road_path_milestones" ALTER COLUMN "created_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "road_path_milestones" ALTER COLUMN "updated_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "road_path_progress" ALTER COLUMN "created_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "road_paths" ALTER COLUMN "created_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "road_paths" ALTER COLUMN "updated_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ALTER COLUMN "created_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ALTER COLUMN "updated_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "updated_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_source_transaction_id_transactions_id_fk" FOREIGN KEY ("source_transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_usage_user_id_idx" ON "ai_usage" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_snapshots_lookup" ON "portfolio_snapshots" USING btree ("portfolio_id","date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transactions_source_transaction_id_idx" ON "transactions" USING btree ("source_transaction_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_transactions_active" ON "transactions" USING btree ("portfolio_id","status","type","current_value") WHERE "transactions"."status" = 'approved';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "trip_contributions_member_id_idx" ON "trip_contributions" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "trip_message_copies_member_id_idx" ON "trip_message_copies" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "trip_photos_item_id_idx" ON "trip_photos" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "trip_shares_member_id_idx" ON "trip_shares" USING btree ("member_id");--> statement-breakpoint
ALTER TABLE "trip_message_copies" ADD CONSTRAINT "trip_message_copies_reader_uq" UNIQUE NULLS NOT DISTINCT("trip_id","member_id");--> statement-breakpoint
-- A debt's recorded balances are matched across plans by `debt_key`, and a
-- row without one falls back to `debt_id`, which goes null when the debt is
-- deleted: the balance then named nothing. Every row takes the key the code
-- already reads for it (`debtKeyOf`, `recordedDebtKey`), so nothing changes
-- for a reader and the history survives its debt.
UPDATE "finance_plan_debts" SET "debt_key" = "id" WHERE "debt_key" IS NULL;--> statement-breakpoint
UPDATE "finance_plan_snapshot_debts" SET "debt_key" = "debt_id" WHERE "debt_key" IS NULL AND "debt_id" IS NOT NULL;--> statement-breakpoint
UPDATE "finance_plan_debt_confirmations" SET "debt_key" = "debt_id" WHERE "debt_key" IS NULL AND "debt_id" IS NOT NULL;
