ALTER TABLE "events" ADD COLUMN "issue_id" uuid;--> statement-breakpoint
CREATE INDEX "events_project_issue_received_at_idx" ON "events" ("project_id","issue_id","received_at" DESC NULLS LAST);