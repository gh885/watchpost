CREATE TABLE "commit_file_changes" (
	"commit_id" uuid,
	"filename" text,
	"type" text NOT NULL,
	CONSTRAINT "commit_file_changes_pkey" PRIMARY KEY("commit_id","filename"),
	CONSTRAINT "commit_file_changes_type_check" CHECK ("type" in ('A', 'D', 'M'))
);
--> statement-breakpoint
CREATE TABLE "commits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"repository" text NOT NULL,
	"key" text NOT NULL,
	"message" text,
	"author_name" text,
	"author_email" text,
	"committed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deploys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"release_id" uuid NOT NULL,
	"environment" text NOT NULL,
	"name" text,
	"url" text,
	"date_started" timestamp with time zone,
	"date_finished" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "release_commits" (
	"release_id" uuid,
	"commit_id" uuid,
	"order" integer NOT NULL,
	CONSTRAINT "release_commits_pkey" PRIMARY KEY("release_id","commit_id"),
	CONSTRAINT "release_commits_order_check" CHECK ("order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "release_project_environments" ADD COLUMN "last_deploy_id" uuid;--> statement-breakpoint
ALTER TABLE "releases" ADD COLUMN "url" text;--> statement-breakpoint
ALTER TABLE "releases" ADD COLUMN "status" text DEFAULT 'open' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "commits_organization_repository_key_idx" ON "commits" ("organization_id","repository","key");--> statement-breakpoint
CREATE INDEX "commits_organization_key_idx" ON "commits" ("organization_id","key");--> statement-breakpoint
CREATE INDEX "deploys_release_finished_idx" ON "deploys" ("release_id","date_finished" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "deploys_organization_created_idx" ON "deploys" ("organization_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "release_commits_release_order_idx" ON "release_commits" ("release_id","order");--> statement-breakpoint
CREATE INDEX "release_commits_commit_idx" ON "release_commits" ("commit_id");--> statement-breakpoint
CREATE INDEX "release_project_environments_last_deploy_idx" ON "release_project_environments" ("last_deploy_id");--> statement-breakpoint
ALTER TABLE "commit_file_changes" ADD CONSTRAINT "commit_file_changes_commit_id_commits_id_fkey" FOREIGN KEY ("commit_id") REFERENCES "commits"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "deploys" ADD CONSTRAINT "deploys_release_id_releases_id_fkey" FOREIGN KEY ("release_id") REFERENCES "releases"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "release_commits" ADD CONSTRAINT "release_commits_release_id_releases_id_fkey" FOREIGN KEY ("release_id") REFERENCES "releases"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "release_commits" ADD CONSTRAINT "release_commits_commit_id_commits_id_fkey" FOREIGN KEY ("commit_id") REFERENCES "commits"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "release_project_environments" ADD CONSTRAINT "release_project_environments_last_deploy_id_deploys_id_fkey" FOREIGN KEY ("last_deploy_id") REFERENCES "deploys"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "releases" ADD CONSTRAINT "releases_status_check" CHECK ("status" in ('open', 'archived'));