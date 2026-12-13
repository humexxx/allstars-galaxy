CREATE TABLE "trip_message_copies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"member_id" uuid,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"copied_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trip_message_copies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trip_message_copies" ADD CONSTRAINT "trip_message_copies_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_message_copies" ADD CONSTRAINT "trip_message_copies_member_id_trip_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."trip_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_message_copies_trip_id_idx" ON "trip_message_copies" USING btree ("trip_id");