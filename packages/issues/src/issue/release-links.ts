import { atDatabase, type Queryable } from "@watchpost/postgres"
import type { IssueId, ProjectId } from "@watchpost/wire"
import { and, desc, eq, inArray, max, sql } from "drizzle-orm"
import { Effect } from "effect"

import { groupHashes, groupReleases, issues } from "./schema.ts"

export const issueReleaseLinks = Effect.fn("issues.releaseLinks")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
) {
  return yield* db
    .select({
      releaseId: groupReleases.releaseId,
      environment: groupReleases.environment,
      first_seen: sql<number>`extract(epoch from min(${groupReleases.firstSeen}))`.mapWith(Number),
      last_seen: sql<number>`extract(epoch from max(${groupReleases.lastSeen}))`.mapWith(Number),
    })
    .from(groupReleases)
    .innerJoin(groupHashes, eq(groupHashes.id, groupReleases.hashId))
    .where(and(eq(groupHashes.issueId, issueId), eq(groupHashes.projectId, projectId)))
    .groupBy(groupReleases.releaseId, groupReleases.environment)
    .orderBy(desc(max(groupReleases.lastSeen)), groupReleases.releaseId, groupReleases.environment)
    .pipe(atDatabase)
})

export const hasUnresolvedReleaseIssues = Effect.fn("issues.hasUnresolvedReleaseIssues")(function* (
  db: Queryable,
  releaseId: string,
) {
  const rows = yield* db
    .select({ issueId: issues.id })
    .from(groupReleases)
    .innerJoin(groupHashes, eq(groupHashes.id, groupReleases.hashId))
    .innerJoin(issues, eq(issues.id, groupHashes.issueId))
    .where(and(eq(groupReleases.releaseId, releaseId), eq(issues.status, "unresolved")))
    .limit(1)
    .pipe(atDatabase)
  return rows.length > 0
})

export const removeReleaseLinks = Effect.fn("issues.removeReleaseLinks")(function* (
  db: Queryable,
  releaseIds: readonly string[],
) {
  if (releaseIds.length === 0) return 0
  const removed = yield* db
    .delete(groupReleases)
    .where(inArray(groupReleases.releaseId, releaseIds))
    .returning({ hashId: groupReleases.hashId })
    .pipe(atDatabase)
  return removed.length
})
