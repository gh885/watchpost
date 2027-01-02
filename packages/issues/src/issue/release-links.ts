import { CorruptError } from "@watchpost/failure"
import { TxDb, atDatabase, type Queryable } from "@watchpost/postgres"
import type { IssueId, ProjectId } from "@watchpost/wire"
import { and, count, desc, eq, inArray, max, sql } from "drizzle-orm"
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
  releaseId: string,
) {
  const db = yield* TxDb
  const linked = () =>
    db
      .select({ issueId: groupHashes.issueId })
      .from(groupReleases)
      .innerJoin(groupHashes, eq(groupHashes.id, groupReleases.hashId))
      .where(eq(groupReleases.releaseId, releaseId))
  const lockedHashes = linked()
    .orderBy(groupHashes.id)
    .for("share", { of: groupHashes })
    .as("locked_hashes")
  yield* db.select({ count: count() }).from(lockedHashes).pipe(atDatabase)
  const lockedIssues = db
    .select({ status: issues.status })
    .from(issues)
    .where(inArray(issues.id, linked()))
    .orderBy(issues.id)
    .for("share")
    .as("locked_issues")
  const [result] = yield* db
    .select({
      unsafe: sql<boolean>`count(*) filter (where ${lockedIssues.status} = 'unresolved') > 0`,
    })
    .from(lockedIssues)
    .pipe(atDatabase)
  if (result === undefined) return yield* new CorruptError({ reason: "缺少发布关联状态" })
  return result.unsafe
})

export const removeReleaseLinks = Effect.fn("issues.removeReleaseLinks")(function* (
  releaseIds: readonly string[],
) {
  if (releaseIds.length === 0) return 0
  const db = yield* TxDb
  const removed = yield* db
    .delete(groupReleases)
    .where(inArray(groupReleases.releaseId, releaseIds))
    .returning({ hashId: groupReleases.hashId })
    .pipe(atDatabase)
  return removed.length
})
