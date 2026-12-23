import type { UnavailableError } from "@watchpost/failure"
import {
  Db,
  atDatabase,
  epochOf,
  leaseQueueStateCounts,
  replayFailedLease,
  type LeaseStateCount,
} from "@watchpost/postgres"
import { desc, eq } from "drizzle-orm"
import { Effect, type Option } from "effect"

import { inbox } from "./tables.ts"

export type QueueStateCount = LeaseStateCount

export type FailedIngestRow = {
  readonly id: string
  readonly projectId: string
  readonly eventId: string
  readonly attempts: number
  readonly lastError: string | null
  readonly availableAt: number
}

export const ingestQueueStats = Effect.fn("IngestQueue.stats")(function* (): Effect.fn.Return<
  readonly QueueStateCount[],
  UnavailableError,
  Db
> {
  return yield* leaseQueueStateCounts(yield* Db, inbox)
})

export const listFailedIngest = Effect.fn("IngestQueue.listFailed")(function* (
  limit: number,
): Effect.fn.Return<readonly FailedIngestRow[], UnavailableError, Db> {
  return yield* (yield* Db)
    .select({
      id: inbox.id,
      projectId: inbox.projectId,
      eventId: inbox.eventId,
      attempts: inbox.attempts,
      lastError: inbox.lastError,
      availableAt: epochOf(inbox.availableAt),
    })
    .from(inbox)
    .where(eq(inbox.state, "failed"))
    .orderBy(desc(inbox.availableAt), desc(inbox.id))
    .limit(limit)
    .pipe(atDatabase)
})

export const replayFailedIngest = Effect.fn("IngestQueue.replayFailed")(function* (
  id: Option.Option<string>,
): Effect.fn.Return<number, UnavailableError, Db> {
  return yield* replayFailedLease(yield* Db, inbox, id)
})
