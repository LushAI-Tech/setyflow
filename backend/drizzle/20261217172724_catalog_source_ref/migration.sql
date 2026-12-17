ALTER TABLE "catalog_songs" ADD COLUMN "source_ref" text;--> statement-breakpoint
CREATE UNIQUE INDEX "catalog_songs_source_ref_unique" ON "catalog_songs" ("source_ref");