ALTER TABLE "writers" ADD COLUMN "band_id" uuid;--> statement-breakpoint
ALTER TABLE "writers" ADD COLUMN "own_entry" boolean DEFAULT false NOT NULL;--> statement-breakpoint
DROP INDEX "writers_name_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "writers_name_unique" ON "writers" (lower("name")) WHERE not "own_entry";--> statement-breakpoint
CREATE UNIQUE INDEX "writers_band_id_unique" ON "writers" ("band_id");--> statement-breakpoint
ALTER TABLE "writers" ADD CONSTRAINT "writers_band_id_bands_id_fkey" FOREIGN KEY ("band_id") REFERENCES "bands"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "writers" ADD CONSTRAINT "writers_one_owner" CHECK ("user_id" is null or "band_id" is null);