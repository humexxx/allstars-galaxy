SET lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "trip_shares" ADD COLUMN "bundle_token" text;--> statement-breakpoint
CREATE INDEX "trip_shares_bundle_token_idx" ON "trip_shares" USING btree ("bundle_token");