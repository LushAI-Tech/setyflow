CREATE TYPE "writer_role" AS ENUM('words_and_music', 'words', 'music');--> statement-breakpoint
CREATE TABLE "song_writers" (
	"song_id" uuid,
	"writer_id" uuid,
	"role" "writer_role" DEFAULT 'words_and_music'::"writer_role" NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "song_writers_pkey" PRIMARY KEY("song_id","writer_id")
);
--> statement-breakpoint
CREATE TABLE "writers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"name" varchar(200) NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "writers_name_not_blank" CHECK (btrim("name") <> '')
);
--> statement-breakpoint
CREATE INDEX "song_writers_writer_id_idx" ON "song_writers" ("writer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "writers_name_unique" ON "writers" (lower("name"));--> statement-breakpoint
ALTER TABLE "song_writers" ADD CONSTRAINT "song_writers_song_id_songs_id_fkey" FOREIGN KEY ("song_id") REFERENCES "songs"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "song_writers" ADD CONSTRAINT "song_writers_writer_id_writers_id_fkey" FOREIGN KEY ("writer_id") REFERENCES "writers"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "writers" ADD CONSTRAINT "writers_created_by_users_id_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL;