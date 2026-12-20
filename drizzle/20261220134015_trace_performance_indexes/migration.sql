ALTER TABLE "spans" ADD COLUMN "user_key" text;--> statement-breakpoint
CREATE INDEX "spans_transactions_start_idx" ON "spans" ("project_id","start_timestamp","span_id") WHERE "is_transaction";--> statement-breakpoint
CREATE INDEX "spans_project_start_idx" ON "spans" ("project_id","start_timestamp");