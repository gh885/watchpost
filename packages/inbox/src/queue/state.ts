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

import { EVENT_TOPIC_VALUES } from "./model.ts"
import { errorInbox, itemInbox, transactionInbox } from "./schema.ts"

export const INGEST_QUEUE_TOPIC_VALUES = [...EVENT_TOPIC_VALUES, "item"] as const
export type IngestQueueTopic = (typeof INGEST_QUEUE_TOPIC_VALUES)[number]

export type QueueStateCount = LeaseStateCount

export type FailedIngestRow = Readonly<
  Pick<typeof errorInbox.$inferSelect, "id" | "projectId" | "attempts" | "lastError">
> & {
  readonly key: string
  readonly availableAt: number
}

const tableOfTopic = (topic: IngestQueueTopic) => {
  if (topic === "transaction") return transactionInbox
  if (topic === "item") return itemInbox
  return errorInbox
}

export const ingestQueueStats = Effect.fn("IngestQueue.stats")(function* (
  topic: IngestQueueTopic,
): Effect.fn.Return<readonly QueueStateCount[], UnavailableError, Db> {
  const db = yield* Db
  return yield* leaseQueueStateCounts(db, tableOfTopic(topic))
})

export const listFailedIngest = Effect.fn("IngestQueue.listFailed")(function* (
  topic: IngestQueueTopic,
  limit: number,
): Effect.fn.Return<readonly FailedIngestRow[], UnavailableError, Db> {
  const db = yield* Db
  if (topic === "item") {
    return yield* db
      .select({
        id: itemInbox.id,
        projectId: itemInbox.projectId,
        key: itemInbox.itemType,
        attempts: itemInbox.attempts,
        lastError: itemInbox.lastError,
        availableAt: epochOf(itemInbox.availableAt),
      })
      .from(itemInbox)
      .where(eq(itemInbox.state, "failed"))
      .orderBy(desc(itemInbox.availableAt), desc(itemInbox.id))
      .limit(limit)
      .pipe(atDatabase)
  }
  const table = topic === "transaction" ? transactionInbox : errorInbox
  return yield* db
    .select({
      id: table.id,
      projectId: table.projectId,
      key: table.eventId,
      attempts: table.attempts,
      lastError: table.lastError,
      availableAt: epochOf(table.availableAt),
    })
    .from(table)
    .where(eq(table.state, "failed"))
    .orderBy(desc(table.availableAt), desc(table.id))
    .limit(limit)
    .pipe(atDatabase)
})

export const replayFailedIngest = Effect.fn("IngestQueue.replayFailed")(function* (
  topic: IngestQueueTopic,
  id: Option.Option<string>,
): Effect.fn.Return<number, UnavailableError, Db> {
  const db = yield* Db
  return yield* replayFailedLease(db, tableOfTopic(topic), id)
})
