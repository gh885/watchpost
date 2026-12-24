CREATE TABLE "ingest_item_inbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"item_type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"blob" bytea,
	"received_at" timestamp with time zone NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_token" uuid,
	"lease_until" timestamp with time zone,
	"last_error" text,
	CONSTRAINT "ingest_item_inbox_state_check" CHECK ("state" in ('pending', 'processing', 'failed')),
	CONSTRAINT "ingest_item_inbox_attempts_check" CHECK ("attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ingest_transaction_inbox" (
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
	"last_error" text,
	CONSTRAINT "ingest_transaction_inbox_state_check" CHECK ("state" in ('pending', 'processing', 'failed')),
	CONSTRAINT "ingest_transaction_inbox_attempts_check" CHECK ("attempts" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ingest_inbox" RENAME TO "ingest_error_inbox";--> statement-breakpoint
ALTER TABLE "ingest_error_inbox" DROP CONSTRAINT "ingest_inbox_state_check";--> statement-breakpoint
ALTER TABLE "ingest_error_inbox" DROP CONSTRAINT "ingest_inbox_attempts_check";--> statement-breakpoint
DROP INDEX "ingest_project_event_idx";--> statement-breakpoint
DROP INDEX "ingest_pending_idx";--> statement-breakpoint
DROP INDEX "ingest_lease_idx";--> statement-breakpoint
DROP INDEX "ingest_failed_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "ingest_error_project_event_idx" ON "ingest_error_inbox" ("project_id","event_id");--> statement-breakpoint
CREATE INDEX "ingest_error_pending_idx" ON "ingest_error_inbox" ("available_at","id") WHERE "state" = 'pending';--> statement-breakpoint
CREATE INDEX "ingest_error_lease_idx" ON "ingest_error_inbox" ("lease_until","id") WHERE "state" = 'processing';--> statement-breakpoint
CREATE INDEX "ingest_error_failed_idx" ON "ingest_error_inbox" ("available_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "state" = 'failed';--> statement-breakpoint
CREATE INDEX "ingest_item_pending_idx" ON "ingest_item_inbox" ("available_at","id") WHERE "state" = 'pending';--> statement-breakpoint
CREATE INDEX "ingest_item_lease_idx" ON "ingest_item_inbox" ("lease_until","id") WHERE "state" = 'processing';--> statement-breakpoint
CREATE INDEX "ingest_item_failed_idx" ON "ingest_item_inbox" ("available_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "state" = 'failed';--> statement-breakpoint
CREATE UNIQUE INDEX "ingest_transaction_project_event_idx" ON "ingest_transaction_inbox" ("project_id","event_id");--> statement-breakpoint
CREATE INDEX "ingest_transaction_pending_idx" ON "ingest_transaction_inbox" ("available_at","id") WHERE "state" = 'pending';--> statement-breakpoint
CREATE INDEX "ingest_transaction_lease_idx" ON "ingest_transaction_inbox" ("lease_until","id") WHERE "state" = 'processing';--> statement-breakpoint
CREATE INDEX "ingest_transaction_failed_idx" ON "ingest_transaction_inbox" ("available_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "state" = 'failed';--> statement-breakpoint
ALTER TABLE "ingest_error_inbox" ADD CONSTRAINT "ingest_error_inbox_state_check" CHECK ("state" in ('pending', 'processing', 'failed'));--> statement-breakpoint
ALTER TABLE "ingest_error_inbox" ADD CONSTRAINT "ingest_error_inbox_attempts_check" CHECK ("attempts" >= 0);--> statement-breakpoint
WITH moved AS (
	DELETE FROM "ingest_error_inbox"
	WHERE "payload"->'event'->'event'->>'type' = 'transaction'
	RETURNING "id", "project_id", "event_id", "payload", "received_at", "state", "attempts", "available_at", "lease_token", "lease_until", "last_error"
)
INSERT INTO "ingest_transaction_inbox" ("id", "project_id", "event_id", "payload", "received_at", "state", "attempts", "available_at", "lease_token", "lease_until", "last_error")
SELECT "id", "project_id", "event_id", "payload", "received_at", "state", "attempts", "available_at", "lease_token", "lease_until", "last_error"
FROM moved
ON CONFLICT ("project_id", "event_id") DO NOTHING;