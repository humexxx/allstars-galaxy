CREATE TABLE "video_pack_channels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pack_id" uuid NOT NULL,
	"channel_id" text NOT NULL,
	"title" text NOT NULL,
	"handle" text,
	"avatar_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video_pack_channels" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "video_pack_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pack_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video_pack_subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "video_packs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"is_shared" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video_packs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "video_pack_channels" ADD CONSTRAINT "video_pack_channels_pack_id_video_packs_id_fk" FOREIGN KEY ("pack_id") REFERENCES "public"."video_packs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_pack_subscriptions" ADD CONSTRAINT "video_pack_subscriptions_pack_id_video_packs_id_fk" FOREIGN KEY ("pack_id") REFERENCES "public"."video_packs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_pack_subscriptions" ADD CONSTRAINT "video_pack_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_packs" ADD CONSTRAINT "video_packs_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "video_pack_channels_pack_channel_idx" ON "video_pack_channels" USING btree ("pack_id","channel_id");--> statement-breakpoint
CREATE UNIQUE INDEX "video_pack_subscriptions_pack_user_idx" ON "video_pack_subscriptions" USING btree ("pack_id","user_id");--> statement-breakpoint
CREATE INDEX "video_pack_subscriptions_user_idx" ON "video_pack_subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "video_packs_owner_idx" ON "video_packs" USING btree ("owner_user_id");