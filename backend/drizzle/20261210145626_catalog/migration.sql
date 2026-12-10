CREATE TYPE "catalog_import_status" AS ENUM('running', 'done', 'failed');--> statement-breakpoint
CREATE TYPE "catalog_source" AS ENUM('admin', 'import');--> statement-breakpoint
CREATE TYPE "catalog_status" AS ENUM('draft', 'published', 'rejected');--> statement-breakpoint
CREATE TABLE "catalog_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"query" varchar(200) NOT NULL,
	"limit" smallint NOT NULL,
	"status" "catalog_import_status" DEFAULT 'running'::"catalog_import_status" NOT NULL,
	"found" integer DEFAULT 0 NOT NULL,
	"created" integer DEFAULT 0 NOT NULL,
	"skipped" integer DEFAULT 0 NOT NULL,
	"error" text,
	"started_by" uuid,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "catalog_song_writers" (
	"catalog_song_id" uuid,
	"writer_id" uuid,
	"role" "writer_role" DEFAULT 'words_and_music'::"writer_role" NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "catalog_song_writers_pkey" PRIMARY KEY("catalog_song_id","writer_id")
);
--> statement-breakpoint
CREATE TABLE "catalog_songs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"title" varchar(200) NOT NULL,
	"original_artist" varchar(200),
	"year" smallint,
	"key" varchar(4),
	"bpm" smallint,
	"time_signature" varchar(5),
	"duration_sec" integer,
	"reference_url" text,
	"public_domain" boolean DEFAULT false NOT NULL,
	"chart" text,
	"status" "catalog_status" NOT NULL,
	"source" "catalog_source" NOT NULL,
	"musicbrainz_id" uuid,
	"import_id" uuid,
	"review_note" text,
	"created_by" uuid,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalog_songs_key_format" CHECK ("key" ~ '^[A-G](#|b)?m?$'),
	CONSTRAINT "catalog_songs_time_signature_format" CHECK ("time_signature" ~ '^[0-9]{1,2}/[0-9]{1,2}$'),
	CONSTRAINT "catalog_songs_bpm_range" CHECK ("bpm" BETWEEN 20 AND 400),
	CONSTRAINT "catalog_songs_duration_nonnegative" CHECK ("duration_sec" >= 0),
	CONSTRAINT "catalog_songs_year_range" CHECK ("year" BETWEEN 1000 AND 2100),
	CONSTRAINT "catalog_songs_chart_public_domain" CHECK ("chart" IS NULL OR "public_domain")
);
--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "catalog_song_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "catalog_imports_one_running" ON "catalog_imports" ("status") WHERE "status" = 'running';--> statement-breakpoint
CREATE INDEX "catalog_song_writers_writer_id_idx" ON "catalog_song_writers" ("writer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "catalog_songs_musicbrainz_id_unique" ON "catalog_songs" ("musicbrainz_id");--> statement-breakpoint
CREATE INDEX "catalog_songs_status_title_idx" ON "catalog_songs" ("status",lower("title"));--> statement-breakpoint
ALTER TABLE "catalog_imports" ADD CONSTRAINT "catalog_imports_started_by_users_id_fkey" FOREIGN KEY ("started_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "catalog_song_writers" ADD CONSTRAINT "catalog_song_writers_catalog_song_id_catalog_songs_id_fkey" FOREIGN KEY ("catalog_song_id") REFERENCES "catalog_songs"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "catalog_song_writers" ADD CONSTRAINT "catalog_song_writers_writer_id_writers_id_fkey" FOREIGN KEY ("writer_id") REFERENCES "writers"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "catalog_songs" ADD CONSTRAINT "catalog_songs_import_id_catalog_imports_id_fkey" FOREIGN KEY ("import_id") REFERENCES "catalog_imports"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "catalog_songs" ADD CONSTRAINT "catalog_songs_created_by_users_id_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "catalog_songs" ADD CONSTRAINT "catalog_songs_reviewed_by_users_id_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "songs" ADD CONSTRAINT "songs_catalog_song_id_catalog_songs_id_fkey" FOREIGN KEY ("catalog_song_id") REFERENCES "catalog_songs"("id") ON DELETE SET NULL;