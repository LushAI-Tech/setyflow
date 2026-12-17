ALTER TABLE "bands" ADD COLUMN "invite_token" varchar(64);--> statement-breakpoint
ALTER TABLE "bands" ADD CONSTRAINT "bands_invite_token_key" UNIQUE("invite_token");