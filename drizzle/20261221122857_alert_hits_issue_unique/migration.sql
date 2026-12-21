DROP INDEX "alert_hits_rule_event_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "alert_hits_rule_issue_event_idx" ON "alert_hits" ("rule_id","issue_id","event_id");