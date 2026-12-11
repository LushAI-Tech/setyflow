CREATE TABLE "setlist_live_sync" (
	"setlist_id" uuid PRIMARY KEY,
	"conductor_user_id" uuid NOT NULL,
	"current_item_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "setlist_live_sync" ADD CONSTRAINT "setlist_live_sync_setlist_id_setlists_id_fkey" FOREIGN KEY ("setlist_id") REFERENCES "setlists"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "setlist_live_sync" ADD CONSTRAINT "setlist_live_sync_conductor_user_id_users_id_fkey" FOREIGN KEY ("conductor_user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "setlist_live_sync" ADD CONSTRAINT "setlist_live_sync_current_item_id_setlist_items_id_fkey" FOREIGN KEY ("current_item_id") REFERENCES "setlist_items"("id") ON DELETE SET NULL;