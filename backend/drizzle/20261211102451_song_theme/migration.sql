CREATE TYPE "song_theme" AS ENUM('christian', 'love', 'patriot', 'folk');--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "theme" "song_theme";