CREATE TABLE "ingest_outcomes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"event_id" text,
	"category" text NOT NULL,
	"outcome" text NOT NULL,
	"reason" text,
	"quantity" integer DEFAULT 1 NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ingest_outcomes_quantity_check" CHECK ("quantity" > 0)
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "event_quota_per_hour" integer;--> statement-breakpoint
CREATE INDEX "ingest_outcomes_project_received_at_idx" ON "ingest_outcomes" ("project_id","received_at");--> statement-breakpoint
CREATE INDEX "ingest_outcomes_project_outcome_received_at_idx" ON "ingest_outcomes" ("project_id","outcome","received_at");