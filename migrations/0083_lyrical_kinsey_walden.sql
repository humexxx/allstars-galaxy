SET lock_timeout = '30s';--> statement-breakpoint
ALTER TABLE "trip_items" ADD COLUMN IF NOT EXISTS "tentative" boolean DEFAULT false NOT NULL;
