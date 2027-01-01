import { TxDb, atDatabase, seenRangeSet, toDate } from "@watchpost/postgres"
import { Effect } from "effect"

import type { IssueReleaseInput } from "./issue-store.ts"
import { groupReleases } from "./schema.ts"

export const recordIssueRelease = Effect.fn("IssueStore.recordRelease")(function* (
  input: IssueReleaseInput,
) {
  const at = toDate(input.timestamp)
  const db = yield* TxDb
  yield* db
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
      set: seenRangeSet(groupReleases, at),
    })
    .pipe(atDatabase)
})
