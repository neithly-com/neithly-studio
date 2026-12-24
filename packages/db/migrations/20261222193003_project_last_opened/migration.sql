ALTER TABLE "projects" ADD COLUMN "opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "opened_by" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_opened_by_accounts_id_fkey" FOREIGN KEY ("opened_by") REFERENCES "accounts"("id") ON DELETE SET NULL;