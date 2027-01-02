LOCK TABLE "ingest_dedup", "ingest_error_inbox", "ingest_transaction_inbox" IN SHARE ROW EXCLUSIVE MODE;--> statement-breakpoint
INSERT INTO "ingest_dedup" ("project_id", "event_id", "received_at")
SELECT "project_id", "event_id", min("received_at")
FROM (
  SELECT "project_id", "event_id", "received_at" FROM "ingest_error_inbox"
  UNION ALL
  SELECT "project_id", "event_id", "received_at" FROM "ingest_transaction_inbox"
) queued
GROUP BY "project_id", "event_id"
ON CONFLICT ("project_id", "event_id") DO NOTHING;--> statement-breakpoint
ALTER TABLE "ingest_error_inbox" ADD CONSTRAINT "ingest_error_dedup_fk" FOREIGN KEY ("project_id","event_id") REFERENCES "ingest_dedup"("project_id","event_id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "ingest_transaction_inbox" ADD CONSTRAINT "ingest_transaction_dedup_fk" FOREIGN KEY ("project_id","event_id") REFERENCES "ingest_dedup"("project_id","event_id") ON DELETE RESTRICT;