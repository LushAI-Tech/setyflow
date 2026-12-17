ALTER TABLE "writers" ADD COLUMN "user_id" uuid;--> statement-breakpoint
DROP INDEX "writers_name_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "writers_name_unique" ON "writers" (lower("name")) WHERE "user_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "writers_user_id_unique" ON "writers" ("user_id");--> statement-breakpoint
CREATE INDEX "writers_name_idx" ON "writers" (lower("name"));--> statement-breakpoint
ALTER TABLE "writers" ADD CONSTRAINT "writers_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL;