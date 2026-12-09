CREATE TABLE "event_node" (
	"project_id" text,
	"event_id" text,
	"data" bytea NOT NULL,
	"timestamp" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_node_pkey" PRIMARY KEY("project_id","event_id")
);
--> statement-breakpoint
ALTER TABLE "events" DROP COLUMN "payload";--> statement-breakpoint
CREATE INDEX "event_node_timestamp_idx" ON "event_node" ("timestamp");