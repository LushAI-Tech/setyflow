ALTER TABLE "setlists" ADD COLUMN "public_token" varchar(64);--> statement-breakpoint
ALTER TABLE "setlists" ADD CONSTRAINT "setlists_public_token_key" UNIQUE("public_token");