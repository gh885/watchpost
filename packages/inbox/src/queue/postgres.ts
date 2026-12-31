import { Db, atDatabase, atDecode, deleteInBatches } from "@watchpost/postgres"
import { eq, lt, sql } from "drizzle-orm"
import { Effect, Layer, Schema } from "effect"

import { ingestClaim, ingestComplete, ingestExhaust, ingestFail } from "./lease-ops.ts"
import { EventPayloadSchema, type EventTopic, topicOfEventType } from "./model.ts"
import { type Delivery, IngestQueue } from "./service.ts"
import {
  encodeInboxInsert,
  errorInbox,
  eventInboxTable,
  inboxColumns,
  ingestDedup,
  transactionInbox,
} from "./tables.ts"

const encodePayloadJson = Schema.encodeEffect(Schema.fromJsonString(EventPayloadSchema))
const decodeInbox = Schema.decodeUnknownEffect(inboxColumns)

export const ingestQueueLayer = Layer.succeed(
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
      const result = yield* (yield* Db)
        .execute(
          sql`with dedup as (
              insert into ${ingestDedup} (project_id, event_id, received_at)
              values (${values.projectId}, ${values.eventId}, ${values.receivedAt})
              on conflict (project_id, event_id) do nothing
              returning 1
            )
            insert into ${table} (project_id, event_id, payload, received_at)
            select ${values.projectId}, ${values.eventId}, ${encodedPayload}::jsonb, ${values.receivedAt}
            from dedup
            on conflict (project_id, event_id) do nothing`,
        )
        .pipe(atDatabase)
      return (result.rowCount ?? 0) > 0
    }),
    claim: Effect.fn("IngestQueue.claim")(function* (
      topic: EventTopic,
      leaseSeconds: number,
      limit?: number,
    ) {
      return yield* ingestClaim(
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
      return yield* ingestComplete(eventInboxTable(topic), delivery)
    }),
    fail: Effect.fn("IngestQueue.fail")(function* (topic, delivery, options) {
      return yield* ingestFail(eventInboxTable(topic), delivery, options)
    }),
    exhaust: Effect.fn("IngestQueue.exhaust")(function* (topic, delivery) {
      return yield* ingestExhaust(eventInboxTable(topic), delivery)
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
      const dedup = yield* deleteInBatches(
        db,
        ingestDedup,
        lt(ingestDedup.receivedAt, before),
        batchSize,
      )
      return { error, transaction, dedup }
    }),
  }),
)
