CREATE TABLE "ingest_dedup" (
	"project_id" text,
	"event_id" text,
	"received_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ingest_dedup_pkey" PRIMARY KEY("project_id","event_id")
);
--> statement-breakpoint
INSERT INTO "ingest_dedup" ("project_id", "event_id", "received_at")
SELECT "project_id", "event_id", "received_at" FROM "ingest_inbox"
ON CONFLICT ("project_id", "event_id") DO NOTHING;--> statement-breakpoint
DELETE FROM "ingest_inbox" WHERE "state" = 'completed';--> statement-breakpoint
DROP INDEX "ingest_pending_idx";--> statement-breakpoint
CREATE INDEX "ingest_pending_idx" ON "ingest_inbox" ("available_at","id") WHERE "state" = 'pending';--> statement-breakpoint
DROP INDEX "ingest_lease_idx";--> statement-breakpoint
CREATE INDEX "ingest_lease_idx" ON "ingest_inbox" ("lease_until","id") WHERE "state" = 'processing';--> statement-breakpoint
DROP INDEX "notification_outbox_pending_idx";--> statement-breakpoint
CREATE INDEX "notification_outbox_pending_idx" ON "notification_outbox" ("available_at","id") WHERE "state" = 'pending';--> statement-breakpoint
DROP INDEX "notification_outbox_lease_idx";--> statement-breakpoint
CREATE INDEX "notification_outbox_lease_idx" ON "notification_outbox" ("lease_until","id") WHERE "state" = 'processing';--> statement-breakpoint
DROP INDEX "monitor_notifications_pending_idx";--> statement-breakpoint
CREATE INDEX "monitor_notifications_pending_idx" ON "monitor_notifications" ("available_at","id") WHERE "state" = 'pending';--> statement-breakpoint
DROP INDEX "monitor_notifications_lease_idx";--> statement-breakpoint
CREATE INDEX "monitor_notifications_lease_idx" ON "monitor_notifications" ("lease_until","id") WHERE "state" = 'processing';--> statement-breakpoint
CREATE INDEX "ingest_failed_idx" ON "ingest_inbox" ("available_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "state" = 'failed';--> statement-breakpoint
CREATE INDEX "ingest_dedup_received_at_idx" ON "ingest_dedup" ("received_at");--> statement-breakpoint
ALTER TABLE "ingest_inbox" DROP CONSTRAINT "ingest_inbox_state_check", ADD CONSTRAINT "ingest_inbox_state_check" CHECK ("state" in ('pending', 'processing', 'failed'));