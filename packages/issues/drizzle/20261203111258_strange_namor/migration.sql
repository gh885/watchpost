CREATE TABLE "issue_activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"issue_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"previous_status" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "issue_activities_issue_idx" ON "issue_activities" ("project_id","issue_id","created_at");--> statement-breakpoint
ALTER TABLE "issue_activities" ADD CONSTRAINT "issue_activities_issue_id_issues_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "issues"("id");