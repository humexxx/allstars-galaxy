CREATE TABLE "trip_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"place" text NOT NULL,
	"started_on" date,
	"ended_on" date,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trip_visits_date_range_chk" CHECK ("trip_visits"."ended_on" IS NULL OR ("trip_visits"."started_on" IS NOT NULL AND "trip_visits"."ended_on" >= "trip_visits"."started_on"))
);
--> statement-breakpoint
ALTER TABLE "trip_visits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trip_visits" ADD CONSTRAINT "trip_visits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_visits_user_id_idx" ON "trip_visits" USING btree ("user_id");