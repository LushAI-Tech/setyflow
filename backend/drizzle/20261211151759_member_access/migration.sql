CREATE TYPE "setlist_member_access" AS ENUM('editor', 'viewer', 'none');--> statement-breakpoint
CREATE TABLE "setlist_member_overrides" (
	"setlist_id" uuid,
	"user_id" uuid,
	"access" "setlist_member_access" NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "setlist_member_overrides_pkey" PRIMARY KEY("setlist_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "setlists" ADD COLUMN "member_access" "setlist_member_access" DEFAULT 'editor'::"setlist_member_access" NOT NULL;--> statement-breakpoint
CREATE INDEX "setlist_member_overrides_user_id_idx" ON "setlist_member_overrides" ("user_id");--> statement-breakpoint
ALTER TABLE "setlist_member_overrides" ADD CONSTRAINT "setlist_member_overrides_setlist_id_setlists_id_fkey" FOREIGN KEY ("setlist_id") REFERENCES "setlists"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "setlist_member_overrides" ADD CONSTRAINT "setlist_member_overrides_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "setlist_member_overrides" ADD CONSTRAINT "setlist_member_overrides_updated_by_users_id_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL;