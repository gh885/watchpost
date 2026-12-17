CREATE TABLE "issue_merges" (
	"child_issue_id" uuid PRIMARY KEY,
	"project_id" text NOT NULL,
	"parent_issue_id" uuid NOT NULL,
	"hashes" jsonb NOT NULL,
	"snapshot" jsonb NOT NULL,
	"releases" jsonb NOT NULL,
	"actor_id" text,
	"merged_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "issue_redirects" (
	"previous_issue_id" uuid PRIMARY KEY,
	"project_id" text NOT NULL,
	"issue_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "issue_merges_parent_idx" ON "issue_merges" ("parent_issue_id","merged_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "issue_redirects_issue_idx" ON "issue_redirects" ("issue_id");--> statement-breakpoint
ALTER TABLE "issue_merges" ADD CONSTRAINT "issue_merges_parent_issue_id_issues_id_fkey" FOREIGN KEY ("parent_issue_id") REFERENCES "issues"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "issue_redirects" ADD CONSTRAINT "issue_redirects_issue_id_issues_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "issues"("id") ON DELETE CASCADE;