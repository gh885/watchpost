ALTER TABLE "project_keys" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "project_keys" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;