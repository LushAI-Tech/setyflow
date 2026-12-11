CREATE TYPE "band_theme" AS ENUM('christian', 'love', 'patriot', 'folk', 'any');--> statement-breakpoint
ALTER TABLE "bands" ADD COLUMN "theme" "band_theme" DEFAULT 'any'::"band_theme" NOT NULL;