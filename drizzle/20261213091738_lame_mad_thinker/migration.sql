CREATE TABLE "artifact_blobs" (
	"checksum" text PRIMARY KEY,
	"size" integer NOT NULL,
	"content" bytea NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "artifact_bundle_files" (
	"bundle_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"path" text NOT NULL,
	"url" text NOT NULL,
	"type" text NOT NULL,
	"debug_id" text
);
--> statement-breakpoint
CREATE TABLE "artifact_bundle_projects" (
	"bundle_id" uuid,
	"project_id" text,
	CONSTRAINT "artifact_bundle_projects_pkey" PRIMARY KEY("bundle_id","project_id")
);
--> statement-breakpoint
CREATE TABLE "artifact_bundles" (
	"id" uuid PRIMARY KEY,
	"organization_id" uuid NOT NULL,
	"checksum" text NOT NULL,
	"release" text,
	"dist" text,
	"size" integer NOT NULL,
	"artifact_count" integer NOT NULL,
	"has_debug_ids" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "artifact_chunks" (
	"organization_id" uuid,
	"checksum" text,
	"size" integer NOT NULL,
	"content" bytea NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artifact_chunks_pkey" PRIMARY KEY("organization_id","checksum")
);
--> statement-breakpoint
CREATE INDEX "artifact_bundle_files_debug_idx" ON "artifact_bundle_files" ("organization_id","debug_id");--> statement-breakpoint
CREATE INDEX "artifact_bundle_files_bundle_idx" ON "artifact_bundle_files" ("bundle_id");--> statement-breakpoint
CREATE INDEX "artifact_bundle_projects_project_idx" ON "artifact_bundle_projects" ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "artifact_bundles_organization_checksum_idx" ON "artifact_bundles" ("organization_id","checksum");--> statement-breakpoint
CREATE INDEX "artifact_bundles_expires_idx" ON "artifact_bundles" ("expires_at");--> statement-breakpoint
CREATE INDEX "artifact_chunks_created_idx" ON "artifact_chunks" ("created_at");--> statement-breakpoint
ALTER TABLE "artifact_bundle_files" ADD CONSTRAINT "artifact_bundle_files_bundle_id_artifact_bundles_id_fkey" FOREIGN KEY ("bundle_id") REFERENCES "artifact_bundles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "artifact_bundle_projects" ADD CONSTRAINT "artifact_bundle_projects_bundle_id_artifact_bundles_id_fkey" FOREIGN KEY ("bundle_id") REFERENCES "artifact_bundles"("id") ON DELETE CASCADE;