CREATE TABLE "project_teams" (
	"project_id" text,
	"team_id" uuid,
	CONSTRAINT "project_teams_pkey" PRIMARY KEY("project_id","team_id")
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "organization_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "slug" text NOT NULL;--> statement-breakpoint
CREATE INDEX "project_teams_team_idx" ON "project_teams" ("team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_organization_slug_idx" ON "projects" ("organization_id","slug");--> statement-breakpoint
ALTER TABLE "project_teams" ADD CONSTRAINT "project_teams_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id");