ALTER TABLE "issue_action_log" ADD COLUMN "origin_hash_id" uuid;--> statement-breakpoint
UPDATE issue_action_log a SET origin_hash_id = h.id
FROM group_summaries s JOIN group_hashes h ON h.id = s.hash_id
JOIN events e ON e.project_id = h.project_id AND e.issue_id = h.issue_id
  AND e.grouping->>'strategy' = h.strategy AND e.grouping->>'hash' = h.hash
WHERE a.project_id = e.project_id AND a.issue_id = e.issue_id
  AND a.type = 'event_counted' AND a.data->>'eventId' = e.event_id;