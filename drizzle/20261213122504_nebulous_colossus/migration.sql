CREATE TABLE "group_resolutions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"issue_id" uuid NOT NULL,
	"type" text NOT NULL,
	"anchor_at" timestamp with time zone NOT NULL,
	"actor_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "group_resolutions_issue_idx" ON "group_resolutions" ("issue_id");--> statement-breakpoint
ALTER TABLE "group_resolutions" ADD CONSTRAINT "group_resolutions_issue_id_issues_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "issues"("id") ON DELETE CASCADE;