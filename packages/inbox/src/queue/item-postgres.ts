import { Db, atDatabase, atDecode, deleteInBatches, toDate } from "@watchpost/postgres"
import { eq, lt, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { IngestItemPayloadSchema } from "./item-model.ts"
import { ingestClaim, ingestComplete, ingestExhaust, ingestFail } from "./lease-ops.ts"
import { IngestItemQueue, type ItemDelivery } from "./service.ts"
import { itemInbox, itemInboxColumns } from "./tables.ts"

const encodeItemPayload = Schema.encodeEffect(IngestItemPayloadSchema)
const decodeItemInbox = Schema.decodeUnknownEffect(itemInboxColumns)

export const ingestItemQueueLayer = Layer.succeed(
  IngestItemQueue,
  IngestItemQueue.of({
    insert: Effect.fn("IngestItemQueue.insert")(function* ({ payload, blob }) {
      const encoded = yield* encodeItemPayload(payload).pipe(atDecode)
      yield* (yield* Db)
        .insert(itemInbox)
        .values({
          projectId: payload.projectId,
          itemType: payload.kind,
          payload: encoded,
          blob: blob !== undefined ? Buffer.from(blob) : null,
          receivedAt: toDate(payload.receivedAt),
        })
        .pipe(atDatabase)
    }),
    claim: Effect.fn("IngestItemQueue.claim")(function* (leaseSeconds: number, limit?: number) {
      return yield* ingestClaim(
        itemInbox,
        leaseSeconds,
        limit ?? 1,
        (raw) => decodeItemInbox(raw).pipe(Effect.option),
        (row, token, raw): ItemDelivery => ({
          id: row.id,
          token,
          attempts: row.attempts,
          payload: row.payload,
          blob:
            raw.blob instanceof Uint8Array
              ? Option.some(new Uint8Array(raw.blob))
              : Option.none<Uint8Array>(),
        }),
      )
    }),
    complete: Effect.fn("IngestItemQueue.complete")(function* (delivery) {
      return yield* ingestComplete(itemInbox, delivery)
    }),
    fail: Effect.fn("IngestItemQueue.fail")(function* (delivery, options) {
      return yield* ingestFail(itemInbox, delivery, options)
    }),
    exhaust: Effect.fn("IngestItemQueue.exhaust")(function* (delivery) {
      return yield* ingestExhaust(itemInbox, delivery)
    }),
    prune: Effect.fn("IngestItemQueue.prune")(function* (before, batchSize = 1000) {
      return yield* deleteInBatches(
        yield* Db,
        itemInbox,
        sql`${eq(itemInbox.state, "failed")} and ${lt(itemInbox.availableAt, before)}`,
        batchSize,
      )
    }),
  }),
)
