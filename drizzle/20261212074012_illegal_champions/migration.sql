CREATE TABLE "alert_hits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"rule_id" uuid NOT NULL,
	"project_id" text NOT NULL,
	"issue_id" uuid NOT NULL,
	"event_id" text NOT NULL,
	"condition" jsonb NOT NULL,
	"observed" integer NOT NULL,
	"fired_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alert_hits_observed_check" CHECK ("observed" >= 0)
);
--> statement-breakpoint
CREATE TABLE "alert_rule_states" (
	"rule_id" uuid,
	"issue_id" uuid,
	"last_fired_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alert_rule_states_pkey" PRIMARY KEY("rule_id","issue_id")
);
--> statement-breakpoint
CREATE TABLE "alert_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" text NOT NULL,
	"name" text NOT NULL,
	"condition" jsonb NOT NULL,
	"throttle_seconds" integer DEFAULT 300 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alert_rules_throttle_seconds_check" CHECK ("throttle_seconds" >= 0)
);
--> statement-breakpoint
CREATE INDEX "issue_action_log_occurrence_idx" ON "issue_action_log" ("issue_id","occurred_at") WHERE "type" = 'event_counted';--> statement-breakpoint
CREATE INDEX "alert_hits_rule_fired_at_idx" ON "alert_hits" ("rule_id","fired_at");--> statement-breakpoint
CREATE INDEX "alert_hits_issue_fired_at_idx" ON "alert_hits" ("project_id","issue_id","fired_at");--> statement-breakpoint
CREATE INDEX "alert_rules_project_idx" ON "alert_rules" ("project_id") WHERE "enabled";--> statement-breakpoint
ALTER TABLE "alert_rule_states" ADD CONSTRAINT "alert_rule_states_rule_id_alert_rules_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "alert_rules"("id") ON DELETE CASCADE;