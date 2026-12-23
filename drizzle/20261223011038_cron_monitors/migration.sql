CREATE TABLE "cron_check_ins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"guid" text NOT NULL,
	"project_id" text NOT NULL,
	"monitor_id" uuid NOT NULL,
	"monitor_environment_id" uuid NOT NULL,
	"environment" text NOT NULL,
	"status" text NOT NULL,
	"duration_ms" integer,
	"expected_time" timestamp with time zone,
	"timeout_at" timestamp with time zone,
	"trace_id" text,
	"release" text,
	"date_added" timestamp with time zone NOT NULL,
	"date_updated" timestamp with time zone NOT NULL,
	CONSTRAINT "cron_check_ins_status_check" CHECK ("status" in ('ok', 'error', 'in_progress', 'missed', 'timeout')),
	CONSTRAINT "cron_check_ins_duration_check" CHECK ("duration_ms" is null or "duration_ms" >= 0)
);
--> statement-breakpoint
CREATE TABLE "cron_incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"monitor_id" uuid NOT NULL,
	"monitor_environment_id" uuid NOT NULL,
	"environment" text NOT NULL,
	"starting_checkin_id" uuid NOT NULL,
	"resolving_checkin_id" uuid,
	"starting_timestamp" timestamp with time zone NOT NULL,
	"last_successful_timestamp" timestamp with time zone,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "cron_monitor_environments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"monitor_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"environment" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"is_muted" boolean DEFAULT false NOT NULL,
	"last_checkin" timestamp with time zone,
	"next_checkin" timestamp with time zone,
	"next_checkin_latest" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cron_monitor_environments_status_check" CHECK ("status" in ('active', 'ok', 'error'))
);
--> statement-breakpoint
CREATE TABLE "cron_monitors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"is_upserting" boolean DEFAULT false NOT NULL,
	"is_muted" boolean DEFAULT false NOT NULL,
	"config" jsonb NOT NULL,
	"alert_actions" jsonb DEFAULT '[]' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cron_monitors_status_check" CHECK ("status" in ('active', 'disabled'))
);
--> statement-breakpoint
CREATE TABLE "monitor_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"monitor_kind" text DEFAULT 'cron' NOT NULL,
	"monitor_id" uuid NOT NULL,
	"incident_id" uuid NOT NULL,
	"event" text NOT NULL,
	"action_index" integer DEFAULT 0 NOT NULL,
	"target" jsonb NOT NULL,
	"payload" jsonb NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_token" uuid,
	"lease_until" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone,
	CONSTRAINT "monitor_notifications_attempts_check" CHECK ("attempts" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "cron_check_ins_project_guid_idx" ON "cron_check_ins" ("project_id","guid");--> statement-breakpoint
CREATE INDEX "cron_check_ins_env_date_added_idx" ON "cron_check_ins" ("monitor_environment_id","date_added" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "cron_check_ins_monitor_date_added_idx" ON "cron_check_ins" ("project_id","monitor_id","date_added" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "cron_check_ins_timeout_idx" ON "cron_check_ins" ("timeout_at") WHERE "status" = 'in_progress' and "timeout_at" is not null;--> statement-breakpoint
CREATE INDEX "cron_check_ins_in_progress_latest_idx" ON "cron_check_ins" ("monitor_environment_id","date_added" DESC NULLS LAST) WHERE "status" = 'in_progress';--> statement-breakpoint
CREATE INDEX "cron_check_ins_date_added_idx" ON "cron_check_ins" ("date_added");--> statement-breakpoint
CREATE UNIQUE INDEX "cron_incidents_open_env_idx" ON "cron_incidents" ("monitor_environment_id") WHERE "resolving_checkin_id" is null;--> statement-breakpoint
CREATE INDEX "cron_incidents_monitor_started_idx" ON "cron_incidents" ("project_id","monitor_id","starting_timestamp" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "cron_incidents_resolved_at_idx" ON "cron_incidents" ("resolved_at") WHERE "resolved_at" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "cron_monitor_environments_monitor_env_idx" ON "cron_monitor_environments" ("monitor_id","environment");--> statement-breakpoint
CREATE INDEX "cron_monitor_environments_project_idx" ON "cron_monitor_environments" ("project_id");--> statement-breakpoint
CREATE INDEX "cron_monitor_environments_next_latest_idx" ON "cron_monitor_environments" ("next_checkin_latest") WHERE "next_checkin_latest" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "cron_monitors_project_slug_idx" ON "cron_monitors" ("project_id","slug");--> statement-breakpoint
CREATE INDEX "cron_monitors_project_created_idx" ON "cron_monitors" ("project_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "monitor_notifications_incident_event_action_idx" ON "monitor_notifications" ("incident_id","event","action_index");--> statement-breakpoint
CREATE INDEX "monitor_notifications_pending_idx" ON "monitor_notifications" ("state","available_at");--> statement-breakpoint
CREATE INDEX "monitor_notifications_lease_idx" ON "monitor_notifications" ("state","lease_until");--> statement-breakpoint
CREATE INDEX "monitor_notifications_monitor_created_idx" ON "monitor_notifications" ("project_id","monitor_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "cron_check_ins" ADD CONSTRAINT "cron_check_ins_monitor_id_cron_monitors_id_fkey" FOREIGN KEY ("monitor_id") REFERENCES "cron_monitors"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cron_check_ins" ADD CONSTRAINT "cron_check_ins_TPKEQfHI3Jxi_fkey" FOREIGN KEY ("monitor_environment_id") REFERENCES "cron_monitor_environments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cron_incidents" ADD CONSTRAINT "cron_incidents_monitor_id_cron_monitors_id_fkey" FOREIGN KEY ("monitor_id") REFERENCES "cron_monitors"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cron_incidents" ADD CONSTRAINT "cron_incidents_Po7c2SuMJLAG_fkey" FOREIGN KEY ("monitor_environment_id") REFERENCES "cron_monitor_environments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cron_monitor_environments" ADD CONSTRAINT "cron_monitor_environments_monitor_id_cron_monitors_id_fkey" FOREIGN KEY ("monitor_id") REFERENCES "cron_monitors"("id") ON DELETE CASCADE;