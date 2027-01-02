UPDATE alert_rules r SET enabled = false
FROM projects p WHERE p.id = r.project_id AND NOT p.enabled AND r.enabled;
--> statement-breakpoint
UPDATE cron_monitors m SET status = 'disabled', updated_at = now()
FROM projects p WHERE p.id = m.project_id AND NOT p.enabled AND m.status = 'active';
--> statement-breakpoint
UPDATE cron_monitor_environments e SET next_checkin = NULL, next_checkin_latest = NULL
FROM projects p WHERE p.id = e.project_id AND NOT p.enabled;
--> statement-breakpoint
UPDATE uptime_monitors m SET status = 'disabled', next_check_at = NULL, lease_token = NULL, lease_until = NULL, updated_at = now()
FROM projects p WHERE p.id = m.project_id AND NOT p.enabled AND m.status = 'active';
--> statement-breakpoint
DELETE FROM notification_outbox n WHERE n.state <> 'delivered' AND NOT EXISTS (
  SELECT 1 FROM alert_rules r JOIN projects p ON p.id = r.project_id
  WHERE r.id = n.rule_id AND p.enabled
);
--> statement-breakpoint
DELETE FROM monitor_notifications n WHERE n.state <> 'delivered' AND (
  NOT EXISTS (SELECT 1 FROM projects p WHERE p.id = n.project_id AND p.enabled)
  OR (n.monitor_kind = 'cron' AND NOT EXISTS (
    SELECT 1 FROM cron_monitors m WHERE m.id = n.monitor_id AND m.project_id = n.project_id
  ))
  OR (n.monitor_kind = 'uptime' AND NOT EXISTS (
    SELECT 1 FROM uptime_monitors m WHERE m.id = n.monitor_id AND m.project_id = n.project_id
  ))
);
