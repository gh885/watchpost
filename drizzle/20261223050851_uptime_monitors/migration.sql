CREATE TABLE "uptime_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"monitor_id" uuid NOT NULL,
	"status" text NOT NULL,
	"reason" text,
	"http_status_code" integer,
	"duration_ms" integer NOT NULL,
	"error_message" text,
	"checked_at" timestamp with time zone NOT NULL,
	CONSTRAINT "uptime_checks_status_check" CHECK ("status" in ('success', 'failure')),
	CONSTRAINT "uptime_checks_duration_check" CHECK ("duration_ms" >= 0)
);
--> statement-breakpoint
CREATE TABLE "uptime_incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"monitor_id" uuid NOT NULL,
	"starting_check_id" uuid NOT NULL,
	"resolving_check_id" uuid,
	"starting_timestamp" timestamp with time zone NOT NULL,
	"last_successful_timestamp" timestamp with time zone,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "uptime_monitors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"method" text DEFAULT 'GET' NOT NULL,
	"headers" jsonb DEFAULT '[]' NOT NULL,
	"body" text,
	"interval_seconds" integer DEFAULT 60 NOT NULL,
	"timeout_ms" integer DEFAULT 10000 NOT NULL,
	"expected_status" integer,
	"body_contains" text,
	"follow_redirects" boolean DEFAULT true NOT NULL,
	"environment" text DEFAULT 'production' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"uptime_status" text DEFAULT 'active' NOT NULL,
	"is_muted" boolean DEFAULT false NOT NULL,
	"downtime_threshold" integer DEFAULT 3 NOT NULL,
	"recovery_threshold" integer DEFAULT 1 NOT NULL,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"consecutive_successes" integer DEFAULT 0 NOT NULL,
	"alert_actions" jsonb DEFAULT '[]' NOT NULL,
	"last_check_at" timestamp with time zone,
	"next_check_at" timestamp with time zone,
	"lease_until" timestamp with time zone,
	"last_status_code" integer,
	"last_duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uptime_monitors_status_check" CHECK ("status" in ('active', 'disabled')),
	CONSTRAINT "uptime_monitors_uptime_status_check" CHECK ("uptime_status" in ('active', 'ok', 'failed')),
	CONSTRAINT "uptime_monitors_method_check" CHECK ("method" in ('GET', 'POST', 'HEAD', 'PUT', 'DELETE', 'PATCH', 'OPTIONS')),
	CONSTRAINT "uptime_monitors_interval_check" CHECK ("interval_seconds" in (60, 300, 600, 1200, 1800, 3600)),
	CONSTRAINT "uptime_monitors_timeout_check" CHECK ("timeout_ms" >= 1000 and "timeout_ms" <= 60000),
	CONSTRAINT "uptime_monitors_expected_status_check" CHECK ("expected_status" is null or ("expected_status" >= 100 and "expected_status" <= 599)),
	CONSTRAINT "uptime_monitors_thresholds_check" CHECK ("downtime_threshold" >= 1 and "downtime_threshold" <= 20 and "recovery_threshold" >= 1 and "recovery_threshold" <= 20),
	CONSTRAINT "uptime_monitors_counters_check" CHECK ("consecutive_failures" >= 0 and "consecutive_successes" >= 0)
);
--> statement-breakpoint
CREATE INDEX "uptime_checks_monitor_checked_idx" ON "uptime_checks" ("project_id","monitor_id","checked_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "uptime_checks_checked_at_idx" ON "uptime_checks" ("checked_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uptime_incidents_open_monitor_idx" ON "uptime_incidents" ("monitor_id") WHERE "resolving_check_id" is null;--> statement-breakpoint
CREATE INDEX "uptime_incidents_monitor_started_idx" ON "uptime_incidents" ("project_id","monitor_id","starting_timestamp" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "uptime_incidents_resolved_at_idx" ON "uptime_incidents" ("resolved_at") WHERE "resolved_at" is not null;--> statement-breakpoint
CREATE INDEX "uptime_monitors_project_created_idx" ON "uptime_monitors" ("project_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "uptime_monitors_due_idx" ON "uptime_monitors" ("next_check_at") WHERE "status" = 'active' and "next_check_at" is not null;--> statement-breakpoint
ALTER TABLE "uptime_checks" ADD CONSTRAINT "uptime_checks_monitor_id_uptime_monitors_id_fkey" FOREIGN KEY ("monitor_id") REFERENCES "uptime_monitors"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "uptime_incidents" ADD CONSTRAINT "uptime_incidents_monitor_id_uptime_monitors_id_fkey" FOREIGN KEY ("monitor_id") REFERENCES "uptime_monitors"("id") ON DELETE CASCADE;