CREATE TABLE "action_log_cursors" (
	"name" text PRIMARY KEY,
	"occurred_at" timestamp with time zone DEFAULT to_timestamp(0) NOT NULL,
	"action_id" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "action_log_cursors_action_id_check" CHECK ("action_id" >= 0)
);
--> statement-breakpoint
CREATE TABLE "issue_action_log" (
	"id" bigserial PRIMARY KEY,
	"project_id" text NOT NULL,
	"issue_id" uuid NOT NULL,
	"type" text NOT NULL,
	"source" text NOT NULL,
	"actor_id" text,
	"data" jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "issue_action_log_position_idx" ON "issue_action_log" ("occurred_at","id");--> statement-breakpoint
CREATE INDEX "issue_action_log_issue_idx" ON "issue_action_log" ("project_id","issue_id","id");