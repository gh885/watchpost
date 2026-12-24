ALTER TABLE "ingest_outcomes" RENAME TO "ingest_outcomes_legacy";--> statement-breakpoint
ALTER TABLE "ingest_outcomes_legacy" RENAME CONSTRAINT "ingest_outcomes_pkey" TO "ingest_outcomes_legacy_pkey";--> statement-breakpoint
ALTER TABLE "ingest_outcomes_legacy" RENAME CONSTRAINT "ingest_outcomes_quantity_check" TO "ingest_outcomes_legacy_quantity_check";--> statement-breakpoint
CREATE TABLE "ingest_outcomes" (
	"project_id" text NOT NULL,
	"bucket" timestamp with time zone NOT NULL,
	"category" text NOT NULL,
	"outcome" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"quantity" bigint NOT NULL,
	CONSTRAINT "ingest_outcomes_pkey" PRIMARY KEY("project_id","bucket","category","outcome","reason"),
	CONSTRAINT "ingest_outcomes_quantity_check" CHECK ("quantity" > 0)
);--> statement-breakpoint
INSERT INTO "ingest_outcomes" ("project_id", "bucket", "category", "outcome", "reason", "quantity")
SELECT
	"project_id",
	date_trunc('minute', "received_at"),
	"category",
	"outcome",
	coalesce("reason", ''),
	sum("quantity")::bigint
FROM "ingest_outcomes_legacy"
GROUP BY 1, 2, 3, 4, 5;--> statement-breakpoint
DROP TABLE "ingest_outcomes_legacy";--> statement-breakpoint
CREATE INDEX "ingest_outcomes_bucket_idx" ON "ingest_outcomes" ("bucket");
