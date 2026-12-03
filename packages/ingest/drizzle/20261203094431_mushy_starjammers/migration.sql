CREATE TABLE "ingest_inbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"event_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_token" uuid,
	"lease_until" timestamp with time zone,
	"last_error" text
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ingest_project_event_idx" ON "ingest_inbox" ("project_id","event_id");--> statement-breakpoint
CREATE INDEX "ingest_pending_idx" ON "ingest_inbox" ("state","available_at");--> statement-breakpoint
CREATE INDEX "ingest_lease_idx" ON "ingest_inbox" ("state","lease_until");