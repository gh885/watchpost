CREATE TABLE "group_summaries" (
	"hash_id" uuid PRIMARY KEY,
	"title" text NOT NULL,
	"location" jsonb,
	"level" text,
	"count" integer DEFAULT 1 NOT NULL,
	"first_seen" timestamp with time zone NOT NULL,
	"last_seen" timestamp with time zone NOT NULL,
	"representative_event_id" text NOT NULL,
	CONSTRAINT "group_summaries_count_check" CHECK ("count" > 0),
	CONSTRAINT "group_summaries_seen_check" CHECK ("first_seen" <= "last_seen")
);
--> statement-breakpoint
ALTER TABLE "group_releases" DROP CONSTRAINT "group_releases_issue_id_issues_id_fkey";--> statement-breakpoint
ALTER TABLE "issue_redirects" DROP CONSTRAINT "issue_redirects_issue_id_issues_id_fkey";--> statement-breakpoint
DROP INDEX "group_releases_release_issue_idx";--> statement-breakpoint
DROP INDEX "group_releases_issue_last_seen_idx";--> statement-breakpoint
DROP INDEX "issue_redirects_issue_idx";--> statement-breakpoint
ALTER TABLE "group_hashes" ADD COLUMN "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "group_releases" ADD COLUMN "hash_id" uuid;--> statement-breakpoint
ALTER TABLE "issue_redirects" ADD COLUMN "hash_id" uuid;--> statement-breakpoint
ALTER TABLE "issue_redirects" ADD COLUMN "parent_hash_id" uuid;--> statement-breakpoint
ALTER TABLE "issue_redirects" ADD COLUMN "snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "issue_redirects" ADD COLUMN "actor_id" text;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
UPDATE issues i SET resolved_at = (
  SELECT max(a.occurred_at) FROM issue_action_log a
  WHERE a.project_id = i.project_id AND a.issue_id = i.id AND a.type = 'status_changed' AND a.data->>'status' = 'resolved'
) WHERE i.status = 'resolved';--> statement-breakpoint
CREATE TEMP TABLE fingerprint_owners ON COMMIT DROP AS
WITH paths AS (
  SELECT h.id, h.issue_id, h.project_id, h.strategy, h.hash,
    array_agg(m.child_issue_id ORDER BY jsonb_array_length(m.hashes)) FILTER (WHERE m.child_issue_id IS NOT NULL) AS path
  FROM group_hashes h LEFT JOIN issue_merges m ON m.parent_issue_id = h.issue_id AND m.project_id = h.project_id
    AND m.hashes @> jsonb_build_array(jsonb_build_object('strategy', h.strategy, 'hash', h.hash))
  WHERE h.issue_id IS NOT NULL GROUP BY h.id, h.issue_id, h.project_id, h.strategy, h.hash
)
SELECT *, coalesce(path[1], issue_id) AS owner, coalesce(path[2], issue_id) AS parent,
  count(*) OVER (PARTITION BY issue_id) > 1 AS merged FROM paths;--> statement-breakpoint
CREATE UNIQUE INDEX ON fingerprint_owners(owner);--> statement-breakpoint
CREATE INDEX ON fingerprint_owners(issue_id);--> statement-breakpoint
UPDATE issue_redirects d SET hash_id = h.id, parent_hash_id = p.id, actor_id = m.actor_id, created_at = m.merged_at,
  snapshot = (m.snapshot - ARRAY['type','count','firstSeen','lastSeen','level','location','representativeEventId'])
    || jsonb_build_object('resolvedAt', null, 'resolution', null)
FROM issue_merges m JOIN fingerprint_owners h ON h.owner = m.child_issue_id AND h.issue_id = m.parent_issue_id
JOIN fingerprint_owners p ON p.owner = h.parent AND p.issue_id = h.issue_id
WHERE d.previous_issue_id = m.child_issue_id AND d.project_id = h.project_id AND d.issue_id = h.issue_id;--> statement-breakpoint
WITH RECURSIVE aliases AS (
  SELECT previous_issue_id, previous_issue_id AS target, project_id FROM issue_redirects WHERE hash_id IS NULL
  UNION
  SELECT d.previous_issue_id, (a.data->>'unmergedIssueId')::uuid, d.project_id FROM aliases d
  JOIN issue_action_log a ON a.project_id = d.project_id AND a.type = 'issues_unmerged' AND a.data->>'mergedIssueId' = d.target::text
), targets AS (
  SELECT a.previous_issue_id, (array_agg(DISTINCT h.id))[1] AS hash_id
  FROM aliases a JOIN fingerprint_owners h ON h.owner = a.target AND h.project_id = a.project_id
  GROUP BY a.previous_issue_id HAVING count(DISTINCT h.id) = 1
)
UPDATE issue_redirects d SET hash_id = t.hash_id FROM targets t WHERE d.previous_issue_id = t.previous_issue_id;--> statement-breakpoint
UPDATE issue_redirects d SET hash_id = h.id FROM fingerprint_owners h
WHERE d.hash_id IS NULL AND d.issue_id = h.issue_id AND d.project_id = h.project_id AND NOT h.merged;--> statement-breakpoint
ALTER TABLE issue_redirects ALTER COLUMN hash_id SET NOT NULL;--> statement-breakpoint
CREATE TEMP TABLE merged_events ON COMMIT DROP AS
SELECT h.id AS hash_id, e.id, e.project_id, e.issue_id, e.event_id, e.timestamp, e.title, e.location, e.level, e.environment, e.release
FROM fingerprint_owners h JOIN events e
  ON e.project_id = h.project_id AND e.issue_id = h.issue_id
  AND e.grouping->>'strategy' = h.strategy AND e.grouping->>'hash' = h.hash
WHERE h.merged;--> statement-breakpoint
INSERT INTO group_summaries (hash_id, title, location, level, count, first_seen, last_seen, representative_event_id)
SELECT DISTINCT ON (hash_id) hash_id, title, location, level, count(*) OVER w, min(timestamp) OVER w, max(timestamp) OVER w, event_id
FROM merged_events WINDOW w AS (PARTITION BY hash_id) ORDER BY hash_id, timestamp DESC, id DESC;--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT FROM issue_merges m LEFT JOIN issue_redirects d ON d.previous_issue_id = m.child_issue_id WHERE d.parent_hash_id IS NULL)
    OR EXISTS (SELECT FROM fingerprint_owners h JOIN issues i ON i.id = h.issue_id LEFT JOIN group_summaries s ON s.hash_id = h.id
      WHERE h.merged GROUP BY i.id HAVING count(s.hash_id) <> count(*) OR sum(s.count) <> i.count OR min(s.first_seen) <> i.first_seen OR max(s.last_seen) <> i.last_seen)
  THEN RAISE EXCEPTION '无法无损拆分历史合并，请恢复完整事件及指纹归属后重试'; END IF;
END $$;--> statement-breakpoint
UPDATE group_releases r SET hash_id = h.id FROM fingerprint_owners h WHERE NOT h.merged AND r.issue_id = h.issue_id;--> statement-breakpoint
CREATE TEMP TABLE merged_links ON COMMIT DROP AS
SELECT e.hash_id, r.issue_id, r.release_id, r.environment, min(e.timestamp) AS first_seen, max(e.timestamp) AS last_seen
FROM group_releases r JOIN merged_events e ON e.issue_id = r.issue_id AND coalesce(e.environment, '') = r.environment
  AND e.timestamp BETWEEN r.first_seen AND r.last_seen
JOIN releases v ON v.id = r.release_id AND v.version = e.release
JOIN release_projects p ON p.release_id = r.release_id AND p.project_id = e.project_id
WHERE r.hash_id IS NULL GROUP BY e.hash_id, r.issue_id, r.release_id, r.environment;--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT issue_id, release_id, environment, first_seen, last_seen FROM group_releases WHERE hash_id IS NULL
    EXCEPT SELECT issue_id, release_id, environment, min(first_seen), max(last_seen) FROM merged_links GROUP BY issue_id, release_id, environment)
  THEN RAISE EXCEPTION '无法确认历史发布归属，请恢复发布及对应事件后重试'; END IF;
END $$;--> statement-breakpoint
DELETE FROM group_releases WHERE hash_id IS NULL;--> statement-breakpoint
DROP TABLE issue_merges;--> statement-breakpoint
ALTER TABLE "group_releases" DROP COLUMN "issue_id";--> statement-breakpoint
INSERT INTO group_releases (hash_id, release_id, environment, first_seen, last_seen)
SELECT hash_id, release_id, environment, first_seen, last_seen FROM merged_links;--> statement-breakpoint
ALTER TABLE "issue_redirects" DROP COLUMN "project_id";--> statement-breakpoint
ALTER TABLE "issue_redirects" DROP COLUMN "issue_id";--> statement-breakpoint
ALTER TABLE "group_releases" ADD PRIMARY KEY ("hash_id","release_id","environment");--> statement-breakpoint
ALTER TABLE "group_hashes" ADD CONSTRAINT "group_hashes_id_key" UNIQUE("id");--> statement-breakpoint
CREATE INDEX "group_releases_release_hash_idx" ON "group_releases" ("release_id","hash_id");--> statement-breakpoint
CREATE INDEX "issue_redirects_hash_idx" ON "issue_redirects" ("hash_id");--> statement-breakpoint
CREATE INDEX "issue_redirects_parent_idx" ON "issue_redirects" ("parent_hash_id");--> statement-breakpoint
CREATE UNIQUE INDEX "issue_redirects_active_idx" ON "issue_redirects" ("hash_id") WHERE "parent_hash_id" is not null;--> statement-breakpoint
ALTER TABLE "group_releases" ADD CONSTRAINT "group_releases_hash_id_group_hashes_id_fkey" FOREIGN KEY ("hash_id") REFERENCES "group_hashes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "group_summaries" ADD CONSTRAINT "group_summaries_hash_id_group_hashes_id_fkey" FOREIGN KEY ("hash_id") REFERENCES "group_hashes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "issue_redirects" ADD CONSTRAINT "issue_redirects_hash_id_group_hashes_id_fkey" FOREIGN KEY ("hash_id") REFERENCES "group_hashes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "issue_redirects" ADD CONSTRAINT "issue_redirects_parent_hash_id_group_hashes_id_fkey" FOREIGN KEY ("parent_hash_id") REFERENCES "group_hashes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "issue_redirects" ADD CONSTRAINT "issue_redirects_merge_check" CHECK (("parent_hash_id" is null) = ("snapshot" is null) and "parent_hash_id" is distinct from "hash_id");