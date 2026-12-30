ALTER TABLE "events" ALTER COLUMN "id" SET DEFAULT uuidv7();--> statement-breakpoint
ALTER TABLE "ingest_error_inbox" ALTER COLUMN "id" SET DEFAULT uuidv7();--> statement-breakpoint
ALTER TABLE "ingest_item_inbox" ALTER COLUMN "id" SET DEFAULT uuidv7();--> statement-breakpoint
ALTER TABLE "ingest_transaction_inbox" ALTER COLUMN "id" SET DEFAULT uuidv7();