CREATE TABLE "issue_occurrences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"issue_id" uuid NOT NULL,
	"event_id" text NOT NULL,
	"trace_id" text NOT NULL,
	"issue_type" text NOT NULL,
	"subtitle" text NOT NULL,
	"evidence_data" jsonb NOT NULL,
	"evidence_display" jsonb NOT NULL,
	"environment" text,
	"release" text,
	"user_key" text,
	"timestamp" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "issue_category" text DEFAULT 'error' NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "issue_type" text DEFAULT 'error' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "issue_occurrences_project_issue_event_idx" ON "issue_occurrences" ("project_id","issue_id","event_id");--> statement-breakpoint
CREATE INDEX "issue_occurrences_project_issue_timestamp_idx" ON "issue_occurrences" ("project_id","issue_id","timestamp" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "issue_occurrences_received_at_idx" ON "issue_occurrences" ("received_at");--> statement-breakpoint
CREATE INDEX "issue_occurrences_project_trace_id_idx" ON "issue_occurrences" ("project_id","trace_id");--> statement-breakpoint
ALTER TABLE "issue_occurrences" ADD CONSTRAINT "issue_occurrences_issue_id_issues_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "issues"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_category_check" CHECK ("issue_category" in ('error', 'performance'));--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_type_check" CHECK ("issue_type" in ('error', 'performance_slow_db_query', 'performance_n_plus_one_db_queries', 'performance_consecutive_db_queries', 'performance_n_plus_one_api_calls', 'performance_consecutive_http', 'performance_large_http_payload', 'performance_render_blocking_asset_span', 'performance_uncompressed_assets'));