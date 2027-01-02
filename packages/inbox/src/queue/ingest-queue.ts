import type { CorruptError, Failure, UnavailableError } from "@watchpost/failure"
import {
  Db,
  TxDb,
  atDatabase,
  atDecode,
  deleteInBatches,
  deleteLease,
  exhaustLease,
  failLease,
} from "@watchpost/postgres"
import { and, eq, lt, notExists, sql } from "drizzle-orm"
import { Context, Effect, Layer, Schema, type Option } from "effect"

import { claimDecodedBatch, encodeIngestFailure } from "./claim.ts"
import {
  EventPayloadSchema,
  type EventPayload,
  type EventTopic,
  topicOfEventType,
} from "./model.ts"
import {
  encodeInboxInsert,
  errorInbox,
  eventInboxTable,
  inboxColumns,
  ingestDedup,
  transactionInbox,
} from "./schema.ts"

const encodePayloadJson = Schema.encodeEffect(Schema.fromJsonString(EventPayloadSchema))
const decodeInbox = Schema.decodeUnknownEffect(inboxColumns)

export type IngestError = CorruptError | UnavailableError

type FailOptions = {
  readonly retryAfter: Option.Option<number>
  readonly failure: Failure
}

export type Delivery = {
  readonly id: string
  readonly token: string
  readonly attempts: number
  readonly payload: EventPayload
}

export type PruneInboxResult = {
  readonly error: number
  readonly transaction: number
  readonly dedup: number
}

export class IngestQueue extends Context.Service<
  IngestQueue,
  {
    readonly insert: (payload: EventPayload) => Effect.Effect<boolean, IngestError, Db>
    readonly claim: (
      topic: EventTopic,
      leaseSeconds: number,
      limit?: number,
    ) => Effect.Effect<readonly Delivery[], IngestError, Db>
    readonly complete: (
      topic: EventTopic,
      delivery: Delivery,
    ) => Effect.Effect<boolean, IngestError, TxDb>
    readonly fail: (
      topic: EventTopic,
      delivery: Delivery,
      options: FailOptions,
    ) => Effect.Effect<boolean, IngestError, Db>
    readonly exhaust: (
      topic: EventTopic,
      delivery: Delivery,
    ) => Effect.Effect<boolean, IngestError, Db>
    readonly prune: (
      before: Date,
      batchSize?: number,
    ) => Effect.Effect<PruneInboxResult, IngestError, Db>
  }
>()("watchpost/ingest/IngestQueue") {
  static readonly layer = Layer.succeed(
    IngestQueue,
    IngestQueue.of({
      insert: Effect.fn("IngestQueue.insert")(function* (payload) {
        const table = eventInboxTable(topicOfEventType(payload.event.event.type))
        const values = yield* encodeInboxInsert({
          projectId: payload.event.project_id,
          eventId: payload.event.event.event_id,
          payload,
          receivedAt: payload.receivedAt,
        }).pipe(atDecode)
        const encodedPayload = yield* encodePayloadJson(payload).pipe(atDecode)
        const db = yield* Db
        const result = yield* db
          .execute(
            sql`with dedup as (
              insert into ${ingestDedup} (project_id, event_id, received_at)
              values (${values.projectId}, ${values.eventId}, ${values.receivedAt})
              on conflict (project_id, event_id) do nothing
              returning 1
            )
            insert into ${table} (project_id, event_id, payload, received_at)
            select ${values.projectId}, ${values.eventId}, ${encodedPayload}::jsonb, ${values.receivedAt}
            from dedup`,
          )
          .pipe(atDatabase)
        return (result.rowCount ?? 0) > 0
      }),
      claim: Effect.fn("IngestQueue.claim")(function* (
        topic: EventTopic,
        leaseSeconds: number,
        limit?: number,
      ) {
        const db = yield* Db
        return yield* claimDecodedBatch(
          db,
          eventInboxTable(topic),
          leaseSeconds,
          limit ?? 1,
          (raw) => decodeInbox(raw).pipe(Effect.option),
          (row, token): Delivery => ({
            id: row.id,
            token,
            attempts: row.attempts,
            payload: row.payload,
          }),
        )
      }),
      complete: Effect.fn("IngestQueue.complete")(function* (topic, delivery) {
        const db = yield* TxDb
        return yield* deleteLease(db, eventInboxTable(topic), delivery)
      }),
      fail: Effect.fn("IngestQueue.fail")(function* (topic, delivery, options) {
        const lastError = yield* encodeIngestFailure(options.failure).pipe(atDatabase)
        const db = yield* Db
        return yield* failLease(db, eventInboxTable(topic), delivery, {
          retryAfter: options.retryAfter,
          lastError,
        })
      }),
      exhaust: Effect.fn("IngestQueue.exhaust")(function* (topic, delivery) {
        const db = yield* Db
        return yield* exhaustLease(db, eventInboxTable(topic), delivery)
      }),
      prune: Effect.fn("IngestQueue.prune")(function* (before, batchSize = 1000) {
        const db = yield* Db
        const error = yield* deleteInBatches(
          db,
          errorInbox,
          sql`${eq(errorInbox.state, "failed")} and ${lt(errorInbox.availableAt, before)}`,
          batchSize,
        )
        const transaction = yield* deleteInBatches(
          db,
          transactionInbox,
          sql`${eq(transactionInbox.state, "failed")} and ${lt(transactionInbox.availableAt, before)}`,
          batchSize,
        )
        const absentFrom = (inbox: typeof errorInbox) =>
          notExists(
            db
              .select({ one: sql`1` })
              .from(inbox)
              .where(
                and(
                  eq(inbox.projectId, ingestDedup.projectId),
                  eq(inbox.eventId, ingestDedup.eventId),
                ),
              ),
          )
        const dedup = yield* deleteInBatches(
          db,
          ingestDedup,
          sql`${lt(ingestDedup.receivedAt, before)} and ${absentFrom(errorInbox)} and ${absentFrom(transactionInbox)}`,
          batchSize,
        )
        return { error, transaction, dedup }
      }),
    }),
  )
}
