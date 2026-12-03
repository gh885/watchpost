CREATE TABLE "project_keys" (
	"public_key" text PRIMARY KEY,
	"project_id" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"token_hash" text NOT NULL UNIQUE,
	"project_id" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" text PRIMARY KEY,
	"enabled" boolean DEFAULT true NOT NULL,
	"config_revision" integer DEFAULT 1 NOT NULL,
	"project_root" text
);
--> statement-breakpoint
CREATE INDEX "project_keys_project_idx" ON "project_keys" ("project_id");--> statement-breakpoint
CREATE INDEX "project_tokens_project_idx" ON "project_tokens" ("project_id");--> statement-breakpoint
ALTER TABLE "project_keys" ADD CONSTRAINT "project_keys_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id");--> statement-breakpoint
ALTER TABLE "project_tokens" ADD CONSTRAINT "project_tokens_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id");