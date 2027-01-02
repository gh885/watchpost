DROP INDEX "event_attachments_project_issue_idx";--> statement-breakpoint
DROP INDEX "user_feedback_project_issue_idx";--> statement-breakpoint
ALTER TABLE "event_attachments" DROP COLUMN "issue_id";--> statement-breakpoint
ALTER TABLE "user_feedback" DROP COLUMN "issue_id";