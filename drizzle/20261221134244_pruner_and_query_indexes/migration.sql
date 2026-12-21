DROP INDEX "spans_project_start_idx";--> statement-breakpoint
DROP INDEX "events_trace_id_idx";--> statement-breakpoint
CREATE INDEX "issue_action_log_issue_activity_idx" ON "issue_action_log" ("project_id","issue_id","occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "type" <> 'event_counted';--> statement-breakpoint
CREATE INDEX "issue_action_log_occurrence_occurred_at_idx" ON "issue_action_log" ("occurred_at") WHERE "type" = 'event_counted';--> statement-breakpoint
CREATE INDEX "issue_occurrences_project_issue_user_key_idx" ON "issue_occurrences" ("project_id","issue_id","user_key");--> statement-breakpoint
CREATE INDEX "issue_occurrences_project_env_timestamp_idx" ON "issue_occurrences" ("project_id","environment","timestamp");--> statement-breakpoint
CREATE INDEX "alert_hits_project_fired_at_idx" ON "alert_hits" ("project_id","fired_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "alert_hits_fired_at_idx" ON "alert_hits" ("fired_at");--> statement-breakpoint
CREATE INDEX "notification_outbox_created_at_idx" ON "notification_outbox" ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ingest_outcomes_received_at_idx" ON "ingest_outcomes" ("received_at");--> statement-breakpoint
CREATE INDEX "artifact_bundles_checksum_idx" ON "artifact_bundles" ("checksum");--> statement-breakpoint
CREATE INDEX "spans_transactions_desc_start_idx" ON "spans" ("project_id","description","start_timestamp") WHERE "is_transaction";--> statement-breakpoint
CREATE INDEX "spans_project_start_trace_idx" ON "spans" ("project_id","start_timestamp","trace_id");