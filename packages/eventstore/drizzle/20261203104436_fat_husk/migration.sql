ALTER TABLE "events" ADD COLUMN "config_revision" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "grouping" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "issue_id" SET NOT NULL;