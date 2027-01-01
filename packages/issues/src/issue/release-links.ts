import { atDatabase, epochOf, type Queryable } from "@watchpost/postgres"
import type { IssueId, ProjectId } from "@watchpost/wire"
import { and, desc, eq, inArray } from "drizzle-orm"
import { Effect } from "effect"

import { groupReleases, issues } from "./schema.ts"

export const issueReleaseLinks = Effect.fn("issues.releaseLinks")(function* (
  db: Queryable,
  projectId: ProjectId,
  issueId: IssueId,
) {
  return yield* db
    .select({
      releaseId: groupReleases.releaseId,
      environment: groupReleases.environment,
      first_seen: epochOf(groupReleases.firstSeen),
      last_seen: epochOf(groupReleases.lastSeen),
    })
    .from(groupReleases)
    .innerJoin(issues, and(eq(issues.id, groupReleases.issueId), eq(issues.projectId, projectId)))
    .where(eq(groupReleases.issueId, issueId))
    .orderBy(desc(groupReleases.lastSeen))
    .pipe(atDatabase)
})

export const hasUnresolvedReleaseIssues = Effect.fn("issues.hasUnresolvedReleaseIssues")(function* (
  db: Queryable,
  releaseId: string,
) {
  const rows = yield* db
    .select({ issueId: groupReleases.issueId })
    .from(groupReleases)
    .innerJoin(issues, eq(issues.id, groupReleases.issueId))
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
    .returning({ issueId: groupReleases.issueId })
    .pipe(atDatabase)
  return removed.length
})
