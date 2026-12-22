import { Db, atDatabase, toDate } from "@watchpost/postgres"
import { inArray, sql } from "drizzle-orm"
import { Effect } from "effect"

import type { IssueReleaseInput } from "../service.ts"
import { groupReleases } from "../tables.ts"

export const recordIssueRelease = Effect.fn("IssueStore.recordRelease")(function* (
  input: IssueReleaseInput,
) {
  const at = toDate(input.timestamp)
  yield* (yield* Db)
    .insert(groupReleases)
    .values({
      issueId: input.issueId,
      releaseId: input.releaseId,
      environment: input.environment,
      firstSeen: at,
      lastSeen: at,
    })
    .onConflictDoUpdate({
      target: [groupReleases.issueId, groupReleases.releaseId, groupReleases.environment],
      set: {
        firstSeen: sql`least(${groupReleases.firstSeen}, ${at})`,
        lastSeen: sql`greatest(${groupReleases.lastSeen}, ${at})`,
      },
    })
    .pipe(atDatabase)
})

export const forgetIssueReleases = Effect.fn("IssueStore.forgetReleases")(function* (
  releaseIds: readonly string[],
) {
  if (releaseIds.length === 0) return 0
  const removed = yield* (yield* Db)
    .delete(groupReleases)
    .where(inArray(groupReleases.releaseId, [...releaseIds]))
    .returning({ issueId: groupReleases.issueId })
    .pipe(atDatabase)
  return removed.length
})
