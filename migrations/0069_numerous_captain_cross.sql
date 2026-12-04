CREATE TABLE "trip_item_discounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"percent" numeric(9, 6) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trip_item_discounts_percent_chk" CHECK ("trip_item_discounts"."percent" >= 0 AND "trip_item_discounts"."percent" <= 100)
);
--> statement-breakpoint
ALTER TABLE "trip_item_discounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trip_members" ADD COLUMN "discount_percent" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "trip_item_discounts" ADD CONSTRAINT "trip_item_discounts_item_id_trip_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."trip_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_item_discounts" ADD CONSTRAINT "trip_item_discounts_member_id_trip_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."trip_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_item_discounts_item_id_idx" ON "trip_item_discounts" USING btree ("item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "trip_item_discounts_item_member_uq" ON "trip_item_discounts" USING btree ("item_id","member_id");--> statement-breakpoint
ALTER TABLE "trip_members" ADD CONSTRAINT "trip_members_discount_chk" CHECK ("trip_members"."discount_percent" IS NULL OR ("trip_members"."discount_percent" >= 0 AND "trip_members"."discount_percent" <= 100));