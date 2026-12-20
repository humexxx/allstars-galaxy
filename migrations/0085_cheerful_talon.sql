CREATE TABLE "video_pack_videos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pack_id" uuid NOT NULL,
	"video_id" text NOT NULL,
	"title" text NOT NULL,
	"channel_title" text NOT NULL,
	"is_short" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video_pack_videos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "video_pack_videos" ADD CONSTRAINT "video_pack_videos_pack_id_video_packs_id_fk" FOREIGN KEY ("pack_id") REFERENCES "public"."video_packs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "video_pack_videos_pack_video_idx" ON "video_pack_videos" USING btree ("pack_id","video_id");