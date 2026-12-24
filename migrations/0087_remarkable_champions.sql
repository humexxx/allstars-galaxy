-- Apply AFTER the release that carries this file is live, not before: code up to
-- v0.39.0 still names both columns in every read and write of user_preferences.
SET lock_timeout = '30s';--> statement-breakpoint
ALTER TABLE "user_preferences" DROP COLUMN "show_context_avatar";--> statement-breakpoint
ALTER TABLE "user_preferences" DROP COLUMN "mascot_character";--> statement-breakpoint
ALTER TABLE "integration_requests" ADD CONSTRAINT "integration_requests_status_chk" CHECK ("integration_requests"."status" IN ('new', 'planned', 'done', 'declined'));