CREATE TYPE "band_role" AS ENUM('owner', 'admin', 'member');--> statement-breakpoint
CREATE TYPE "item_live_status" AS ENUM('planned', 'played', 'skipped');--> statement-breakpoint
CREATE TYPE "item_transition" AS ENUM('stop', 'segue', 'pause');--> statement-breakpoint
CREATE TYPE "setlist_item_type" AS ENUM('song', 'break', 'set_divider', 'encore', 'note');--> statement-breakpoint
CREATE TYPE "setlist_role" AS ENUM('editor', 'viewer');--> statement-breakpoint
CREATE TYPE "setlist_status" AS ENUM('draft', 'ready', 'performed');--> statement-breakpoint
CREATE TABLE "band_members" (
	"band_id" uuid,
	"user_id" uuid,
	"role" "band_role" DEFAULT 'member'::"band_role" NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "band_members_pkey" PRIMARY KEY("band_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "bands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"name" varchar(100) NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "setlist_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"setlist_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"type" "setlist_item_type" NOT NULL,
	"song_id" uuid,
	"title" varchar(200),
	"key" varchar(4),
	"bpm" smallint,
	"duration_sec" integer,
	"capo" smallint,
	"tuning" varchar(50),
	"lead_vocal" varchar(100),
	"notes" text,
	"transition" "item_transition" DEFAULT 'stop'::"item_transition" NOT NULL,
	"live_status" "item_live_status" DEFAULT 'planned'::"item_live_status" NOT NULL,
	"played_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "setlist_items_song_has_source" CHECK ("type" <> 'song' OR "song_id" IS NOT NULL OR "title" IS NOT NULL),
	CONSTRAINT "setlist_items_song_id_only_for_songs" CHECK ("type" = 'song' OR "song_id" IS NULL),
	CONSTRAINT "setlist_items_position_nonnegative" CHECK ("position" >= 0),
	CONSTRAINT "setlist_items_key_format" CHECK ("key" ~ '^[A-G](#|b)?m?$'),
	CONSTRAINT "setlist_items_bpm_range" CHECK ("bpm" BETWEEN 20 AND 400),
	CONSTRAINT "setlist_items_duration_nonnegative" CHECK ("duration_sec" >= 0),
	CONSTRAINT "setlist_items_capo_range" CHECK ("capo" BETWEEN 0 AND 12)
);
--> statement-breakpoint
CREATE TABLE "setlist_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"setlist_id" uuid NOT NULL,
	"user_id" uuid,
	"band_id" uuid,
	"role" "setlist_role" NOT NULL,
	"added_by" uuid,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "setlist_shares_setlist_user_unique" UNIQUE("setlist_id","user_id"),
	CONSTRAINT "setlist_shares_setlist_band_unique" UNIQUE("setlist_id","band_id"),
	CONSTRAINT "setlist_shares_one_grantee" CHECK (("user_id" IS NULL) <> ("band_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "setlists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"band_id" uuid,
	"owner_user_id" uuid,
	"name" varchar(200) NOT NULL,
	"event_date" date,
	"venue" varchar(200),
	"target_duration_sec" integer,
	"status" "setlist_status" DEFAULT 'draft'::"setlist_status" NOT NULL,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "setlists_one_owner" CHECK (("band_id" IS NULL) <> ("owner_user_id" IS NULL)),
	CONSTRAINT "setlists_target_duration_nonnegative" CHECK ("target_duration_sec" >= 0)
);
--> statement-breakpoint
CREATE TABLE "songs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"band_id" uuid,
	"owner_user_id" uuid,
	"title" varchar(200) NOT NULL,
	"artist" varchar(200),
	"key" varchar(4),
	"bpm" smallint,
	"time_signature" varchar(5),
	"duration_sec" integer,
	"capo" smallint,
	"tuning" varchar(50),
	"chart" text,
	"reference_url" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"notes" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "songs_one_owner" CHECK (("band_id" IS NULL) <> ("owner_user_id" IS NULL)),
	CONSTRAINT "songs_key_format" CHECK ("key" ~ '^[A-G](#|b)?m?$'),
	CONSTRAINT "songs_bpm_range" CHECK ("bpm" BETWEEN 20 AND 400),
	CONSTRAINT "songs_duration_nonnegative" CHECK ("duration_sec" >= 0),
	CONSTRAINT "songs_capo_range" CHECK ("capo" BETWEEN 0 AND 12),
	CONSTRAINT "songs_time_signature_format" CHECK ("time_signature" ~ '^[0-9]{1,2}/[0-9]{1,2}$')
);
--> statement-breakpoint
CREATE INDEX "band_members_user_id_idx" ON "band_members" ("user_id");--> statement-breakpoint
CREATE INDEX "setlist_items_setlist_position_idx" ON "setlist_items" ("setlist_id","position");--> statement-breakpoint
CREATE INDEX "setlist_items_song_id_idx" ON "setlist_items" ("song_id");--> statement-breakpoint
CREATE INDEX "setlist_shares_user_id_idx" ON "setlist_shares" ("user_id");--> statement-breakpoint
CREATE INDEX "setlist_shares_band_id_idx" ON "setlist_shares" ("band_id");--> statement-breakpoint
CREATE INDEX "setlists_band_id_idx" ON "setlists" ("band_id");--> statement-breakpoint
CREATE INDEX "setlists_owner_user_id_idx" ON "setlists" ("owner_user_id");--> statement-breakpoint
CREATE INDEX "songs_band_title_idx" ON "songs" ("band_id",lower("title"));--> statement-breakpoint
CREATE INDEX "songs_owner_title_idx" ON "songs" ("owner_user_id",lower("title"));--> statement-breakpoint
ALTER TABLE "band_members" ADD CONSTRAINT "band_members_band_id_bands_id_fkey" FOREIGN KEY ("band_id") REFERENCES "bands"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "band_members" ADD CONSTRAINT "band_members_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "bands" ADD CONSTRAINT "bands_created_by_users_id_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "setlist_items" ADD CONSTRAINT "setlist_items_setlist_id_setlists_id_fkey" FOREIGN KEY ("setlist_id") REFERENCES "setlists"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "setlist_items" ADD CONSTRAINT "setlist_items_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id");--> statement-breakpoint
ALTER TABLE "setlist_shares" ADD CONSTRAINT "setlist_shares_setlist_id_setlists_id_fkey" FOREIGN KEY ("setlist_id") REFERENCES "setlists"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "setlist_shares" ADD CONSTRAINT "setlist_shares_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "setlist_shares" ADD CONSTRAINT "setlist_shares_band_id_bands_id_fkey" FOREIGN KEY ("band_id") REFERENCES "bands"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "setlist_shares" ADD CONSTRAINT "setlist_shares_added_by_users_id_fkey" FOREIGN KEY ("added_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "setlists" ADD CONSTRAINT "setlists_band_id_bands_id_fkey" FOREIGN KEY ("band_id") REFERENCES "bands"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "setlists" ADD CONSTRAINT "setlists_owner_user_id_users_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "setlists" ADD CONSTRAINT "setlists_created_by_users_id_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "songs" ADD CONSTRAINT "songs_band_id_bands_id_fkey" FOREIGN KEY ("band_id") REFERENCES "bands"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "songs" ADD CONSTRAINT "songs_owner_user_id_users_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE;