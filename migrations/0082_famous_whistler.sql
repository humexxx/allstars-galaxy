SET lock_timeout = '30s';--> statement-breakpoint
ALTER TABLE "trip_contributions" ADD COLUMN IF NOT EXISTS "currency" text;--> statement-breakpoint
ALTER TABLE "trip_contributions" ADD COLUMN IF NOT EXISTS "exchange_rate" numeric(18, 8);--> statement-breakpoint
ALTER TABLE "trip_items" ADD COLUMN IF NOT EXISTS "currency" text;--> statement-breakpoint
ALTER TABLE "trip_items" ADD COLUMN IF NOT EXISTS "exchange_rate" numeric(18, 8);
