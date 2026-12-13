CREATE TABLE "group_releases" (
	"issue_id" uuid,
	"release_id" uuid,
	"environment" text DEFAULT '',
	"first_seen" timestamp with time zone NOT NULL,
	"last_seen" timestamp with time zone NOT NULL,
	CONSTRAINT "group_releases_pkey" PRIMARY KEY("issue_id","release_id","environment")
);
--> statement-breakpoint
CREATE TABLE "release_project_environments" (
	"release_id" uuid,
	"project_id" text,
	"environment" text DEFAULT '',
	"new_issues_count" integer DEFAULT 0 NOT NULL,
	"first_seen" timestamp with time zone NOT NULL,
	"last_seen" timestamp with time zone NOT NULL,
	CONSTRAINT "release_project_environments_pkey" PRIMARY KEY("release_id","project_id","environment")
);
--> statement-breakpoint
CREATE TABLE "release_projects" (
	"release_id" uuid,
	"project_id" text,
	"new_groups" integer DEFAULT 0 NOT NULL,
	"first_seen" timestamp with time zone NOT NULL,
	"last_seen" timestamp with time zone NOT NULL,
	CONSTRAINT "release_projects_pkey" PRIMARY KEY("release_id","project_id")
);
--> statement-breakpoint
CREATE TABLE "releases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"version" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"released_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "group_releases_release_issue_idx" ON "group_releases" ("release_id","issue_id");--> statement-breakpoint
CREATE INDEX "group_releases_issue_last_seen_idx" ON "group_releases" ("issue_id","last_seen" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "release_project_environments_project_last_seen_idx" ON "release_project_environments" ("project_id","environment","last_seen" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "release_projects_project_last_seen_idx" ON "release_projects" ("project_id","last_seen" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "releases_organization_version_idx" ON "releases" ("organization_id","version");--> statement-breakpoint
CREATE INDEX "releases_organization_created_idx" ON "releases" ("organization_id","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "group_releases" ADD CONSTRAINT "group_releases_issue_id_issues_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "issues"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "release_project_environments" ADD CONSTRAINT "release_project_environments_release_id_releases_id_fkey" FOREIGN KEY ("release_id") REFERENCES "releases"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "release_project_environments" ADD CONSTRAINT "release_project_environments_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "release_projects" ADD CONSTRAINT "release_projects_release_id_releases_id_fkey" FOREIGN KEY ("release_id") REFERENCES "releases"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "release_projects" ADD CONSTRAINT "release_projects_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE;