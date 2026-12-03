ALTER TABLE "events" ADD COLUMN "title" text NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "location" jsonb;--> statement-breakpoint
DROP INDEX "events_project_received_at_idx";--> statement-breakpoint
CREATE INDEX "events_project_received_at_idx" ON "events" ("project_id","received_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
DROP INDEX "events_project_environment_received_at_idx";--> statement-breakpoint
CREATE INDEX "events_project_environment_received_at_idx" ON "events" ("project_id","environment","received_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
DROP INDEX "events_project_issue_received_at_idx";--> statement-breakpoint
CREATE INDEX "events_project_issue_received_at_idx" ON "events" ("project_id","issue_id","received_at" DESC NULLS LAST,"id" DESC NULLS LAST);