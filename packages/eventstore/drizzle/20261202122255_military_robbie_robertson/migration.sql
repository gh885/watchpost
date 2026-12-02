CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"event_id" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"timestamp" timestamp with time zone NOT NULL,
	"type" text NOT NULL,
	"level" text,
	"platform" text,
	"environment" text,
	"release" text,
	"trace_id" text,
	"payload" jsonb NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "events_project_event_id_idx" ON "events" ("project_id","event_id");--> statement-breakpoint
CREATE INDEX "events_project_received_at_idx" ON "events" ("project_id","received_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "events_project_environment_received_at_idx" ON "events" ("project_id","environment","received_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "events_trace_id_idx" ON "events" ("trace_id");