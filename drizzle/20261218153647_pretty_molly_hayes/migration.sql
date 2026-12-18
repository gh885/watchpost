INSERT INTO "issue_action_log" ("project_id", "issue_id", "type", "source", "actor_id", "idempotency_key", "data", "occurred_at")
SELECT a."project_id",
       a."issue_id",
       'status_changed',
       'backfill',
       a."actor_id",
       'activity:' || a."id"::text,
       jsonb_build_object(
         'issueId', a."issue_id",
         'previousStatus', a."previous_status",
         'status', a."status"
       ),
       a."created_at"
FROM "issue_activities" a
WHERE NOT EXISTS (
  SELECT 1
  FROM "issue_action_log" f
  WHERE f."project_id" = a."project_id"
    AND f."issue_id" = a."issue_id"
    AND f."actor_id" IS NOT DISTINCT FROM a."actor_id"
    AND f."occurred_at" >= a."created_at" - interval '5 minutes'
    AND f."occurred_at" <= a."created_at" + interval '5 minutes'
    AND (
      (
        f."type" = 'status_changed'
        AND f."data" ->> 'previousStatus' = a."previous_status"
        AND f."data" ->> 'status' = a."status"
      )
      OR (
        f."type" = 'issue_regressed'
        AND a."previous_status" = 'resolved'
        AND a."status" = 'unresolved'
        AND a."actor_id" IS NULL
      )
    )
)
ORDER BY a."created_at", a."issue_id", a."id"
ON CONFLICT ("project_id", "idempotency_key") WHERE "idempotency_key" IS NOT NULL DO NOTHING;--> statement-breakpoint
DROP TABLE "issue_activities";
