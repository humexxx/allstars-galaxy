SET lock_timeout = '30s';--> statement-breakpoint
ALTER TABLE "price_assets" ADD COLUMN IF NOT EXISTS "last_attempt_at" timestamp with time zone;
