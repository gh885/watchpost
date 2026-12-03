CREATE TABLE "group_hashes" (
	"project_id" text,
	"strategy" text,
	"hash" text,
	"issue_id" uuid,
	CONSTRAINT "group_hashes_pkey" PRIMARY KEY("project_id","strategy","hash")
);
--> statement-breakpoint
DROP INDEX "issues_project_fingerprint_idx";--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "representative_event_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" DROP COLUMN "fingerprint";--> statement-breakpoint
DROP INDEX "issues_project_last_seen_idx";--> statement-breakpoint
CREATE INDEX "issues_project_last_seen_idx" ON "issues" ("project_id","last_seen" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
DROP INDEX "issues_project_status_last_seen_idx";--> statement-breakpoint
CREATE INDEX "issues_project_status_last_seen_idx" ON "issues" ("project_id","status","last_seen" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "group_hashes_issue_idx" ON "group_hashes" ("issue_id");--> statement-breakpoint
ALTER TABLE "group_hashes" ADD CONSTRAINT "group_hashes_issue_id_issues_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "issues"("id");