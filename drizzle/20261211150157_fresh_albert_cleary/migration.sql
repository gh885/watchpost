DROP INDEX "projects_organization_slug_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "projects_organization_slug_idx" ON "projects" ("organization_id","slug") WHERE "enabled";