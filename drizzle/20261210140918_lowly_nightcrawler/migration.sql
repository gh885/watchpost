DROP INDEX "events_project_issue_timestamp_idx";--> statement-breakpoint
CREATE INDEX "events_project_issue_timestamp_idx" ON "events" ("project_id","issue_id","timestamp","event_id");--> statement-breakpoint
DROP INDEX "issue_activities_issue_idx";--> statement-breakpoint
CREATE INDEX "issue_activities_issue_idx" ON "issue_activities" ("project_id","issue_id","created_at","id");--> statement-breakpoint
CREATE INDEX "events_project_release_received_at_idx" ON "events" ("project_id","release","received_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "issues_project_assignee_idx" ON "issues" ("project_id","assignee_id");