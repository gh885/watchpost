CREATE TABLE "event_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"event_id" text NOT NULL,
	"issue_id" uuid,
	"name" text NOT NULL,
	"type" text DEFAULT 'event.attachment' NOT NULL,
	"content_type" text DEFAULT 'application/octet-stream' NOT NULL,
	"size" integer NOT NULL,
	"sha1" text NOT NULL,
	"data" bytea NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_attachments_size_check" CHECK ("size" >= 0)
);
--> statement-breakpoint
CREATE TABLE "user_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"event_id" text NOT NULL,
	"associated_event_id" text,
	"issue_id" uuid,
	"source" text NOT NULL,
	"name" text,
	"email" text,
	"message" text NOT NULL,
	"url" text,
	"environment" text,
	"release" text,
	"status" text DEFAULT 'unresolved' NOT NULL,
	"timestamp" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_feedback_source_check" CHECK ("source" in ('feedback', 'user_report', 'api')),
	CONSTRAINT "user_feedback_status_check" CHECK ("status" in ('unresolved', 'resolved'))
);
--> statement-breakpoint
CREATE INDEX "event_attachments_project_event_idx" ON "event_attachments" ("project_id","event_id","received_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "event_attachments_project_issue_idx" ON "event_attachments" ("project_id","issue_id","received_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "issue_id" is not null;--> statement-breakpoint
CREATE INDEX "event_attachments_received_at_idx" ON "event_attachments" ("received_at");--> statement-breakpoint
CREATE UNIQUE INDEX "user_feedback_project_event_source_idx" ON "user_feedback" ("project_id","event_id","source");--> statement-breakpoint
CREATE INDEX "user_feedback_project_received_at_idx" ON "user_feedback" ("project_id","received_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "user_feedback_project_status_received_at_idx" ON "user_feedback" ("project_id","status","received_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "user_feedback_project_issue_idx" ON "user_feedback" ("project_id","issue_id","received_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "issue_id" is not null;--> statement-breakpoint
CREATE INDEX "user_feedback_project_associated_event_idx" ON "user_feedback" ("project_id","associated_event_id") WHERE "associated_event_id" is not null;--> statement-breakpoint
CREATE INDEX "user_feedback_received_at_idx" ON "user_feedback" ("received_at");