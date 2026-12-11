ALTER TABLE "event_node" RENAME COLUMN "timestamp" TO "received_at";--> statement-breakpoint
ALTER INDEX "event_node_timestamp_idx" RENAME TO "event_node_received_at_idx";--> statement-breakpoint
UPDATE "event_node" AS n SET "received_at" = e."received_at" FROM "events" AS e WHERE e."project_id" = n."project_id" AND e."event_id" = n."event_id";--> statement-breakpoint
CREATE INDEX "events_received_at_idx" ON "events" ("received_at");
