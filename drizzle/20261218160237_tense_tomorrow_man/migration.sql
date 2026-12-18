CREATE TABLE "spans" (
	"project_id" text,
	"trace_id" text,
	"span_id" text,
	"parent_span_id" text,
	"transaction_event_id" text NOT NULL,
	"is_transaction" boolean NOT NULL,
	"op" text,
	"description" text,
	"start_timestamp" timestamp with time zone NOT NULL,
	"end_timestamp" timestamp with time zone NOT NULL,
	"status" text,
	"tags" jsonb DEFAULT '{}' NOT NULL,
	"release" text,
	"environment" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "spans_pkey" PRIMARY KEY("project_id","trace_id","span_id")
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "span_id" text;--> statement-breakpoint
CREATE INDEX "events_project_trace_id_idx" ON "events" ("project_id","trace_id");--> statement-breakpoint
CREATE INDEX "spans_timeline_idx" ON "spans" ("project_id","trace_id","start_timestamp","span_id");--> statement-breakpoint
CREATE INDEX "spans_received_at_idx" ON "spans" ("received_at");