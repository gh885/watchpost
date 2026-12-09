ALTER TABLE "events" ADD COLUMN "user_key" text;--> statement-breakpoint
CREATE INDEX "events_project_issue_user_key_idx" ON "events" ("project_id","issue_id","user_key");