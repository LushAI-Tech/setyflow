ALTER TABLE "writers" ADD COLUMN "photo_url" text;--> statement-breakpoint
ALTER TABLE "writers" ADD COLUMN "photo_key" text;--> statement-breakpoint
ALTER TABLE "writers" ADD COLUMN "bio" text;--> statement-breakpoint
ALTER TABLE "writers" ADD COLUMN "born_year" smallint;--> statement-breakpoint
ALTER TABLE "writers" ADD COLUMN "died_year" smallint;--> statement-breakpoint
ALTER TABLE "writers" ADD COLUMN "origin" varchar(200);--> statement-breakpoint
ALTER TABLE "writers" ADD COLUMN "website_url" text;--> statement-breakpoint
ALTER TABLE "writers" ADD CONSTRAINT "writers_years_order" CHECK ("died_year" >= "born_year");