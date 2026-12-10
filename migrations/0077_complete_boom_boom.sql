ALTER TABLE "ai_settings" ADD COLUMN "feature_models" jsonb;--> statement-breakpoint
ALTER TABLE "finance_plan_sheets" ADD COLUMN "answers" jsonb DEFAULT '[]'::jsonb NOT NULL;