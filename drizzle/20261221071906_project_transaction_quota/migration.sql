ALTER TABLE "projects" ADD COLUMN "transaction_quota_per_hour" integer;--> statement-breakpoint
CREATE INDEX "ingest_outcomes_project_category_outcome_received_at_idx" ON "ingest_outcomes" ("project_id","category","outcome","received_at");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_event_quota_check" CHECK ("event_quota_per_hour" is null or "event_quota_per_hour" > 0);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_transaction_quota_check" CHECK ("transaction_quota_per_hour" is null or "transaction_quota_per_hour" > 0);