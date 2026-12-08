CREATE TABLE "saved_issue_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"query" text NOT NULL,
	"sort" text,
	"range" text,
	"environment" text,
	"status" text,
	"view" text,
	"trend" text,
	"start" integer,
	"end" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "saved_issue_views_project_owner_idx" ON "saved_issue_views" ("project_id","owner_id");