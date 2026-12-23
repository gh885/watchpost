import { TxDb, atDatabase, toDate } from "@watchpost/postgres"
import { sql } from "drizzle-orm"
import { Effect } from "effect"

import type { IssueReleaseInput } from "../service.ts"
import { groupReleases } from "../tables.ts"

export const recordIssueRelease = Effect.fn("IssueStore.recordRelease")(function* (
  input: IssueReleaseInput,
) {
  const at = toDate(input.timestamp)
  yield* (yield* TxDb)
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
