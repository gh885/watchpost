import type { Failure } from "@watchpost/failure"
import {
  Db,
  TxDb,
  atDatabase,
  atDecode,
  deleteInBatches,
  deleteLease,
  exhaustLease,
  failLease,
  toDate,
} from "@watchpost/postgres"
import { eq, lt, sql } from "drizzle-orm"
import { Context, Effect, Layer, Option, Schema } from "effect"

import { claimDecodedBatch, encodeIngestFailure } from "./claim.ts"
import type { Delivery, IngestError } from "./ingest-queue.ts"

const encodeItemPayload = Schema.encodeEffect(IngestItemPayloadSchema)
const decodeItemInbox = Schema.decodeUnknownEffect(itemInboxColumns)
import { IngestItemPayloadSchema, type IngestItemPayload } from "./model.ts"
import { itemInbox, itemInboxColumns } from "./schema.ts"

type FailOptions = {
  readonly retryAfter: Option.Option<number>
  readonly failure: Failure
}

export type ItemDelivery = Omit<Delivery, "payload"> & {
  readonly payload: IngestItemPayload
  readonly blob: Option.Option<Uint8Array>
}

export type EnqueueItemInput = {
  readonly payload: IngestItemPayload
  readonly blob?: Uint8Array
}

export class IngestItemQueue extends Context.Service<
  IngestItemQueue,
  {
    readonly insert: (input: EnqueueItemInput) => Effect.Effect<void, IngestError, Db>
    readonly claim: (
      leaseSeconds: number,
      limit?: number,
    ) => Effect.Effect<readonly ItemDelivery[], IngestError, Db>
    readonly complete: (delivery: ItemDelivery) => Effect.Effect<boolean, IngestError, TxDb>
    readonly fail: (
      delivery: ItemDelivery,
      options: FailOptions,
    ) => Effect.Effect<boolean, IngestError, Db>
    readonly exhaust: (delivery: ItemDelivery) => Effect.Effect<boolean, IngestError, Db>
    readonly prune: (before: Date, batchSize?: number) => Effect.Effect<number, IngestError, Db>
  }
>()("watchpost/ingest/IngestItemQueue") {
  static readonly layer = Layer.succeed(
    IngestItemQueue,
    IngestItemQueue.of({
      insert: Effect.fn("IngestItemQueue.insert")(function* ({ payload, blob }) {
        const encoded = yield* encodeItemPayload(payload).pipe(atDecode)
        const db = yield* Db
        yield* db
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
        const db = yield* Db
        return yield* claimDecodedBatch(
          db,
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
        const db = yield* TxDb
        return yield* deleteLease(db, itemInbox, delivery)
      }),
      fail: Effect.fn("IngestItemQueue.fail")(function* (delivery, options) {
        const lastError = yield* encodeIngestFailure(options.failure).pipe(atDatabase)
        const db = yield* Db
        return yield* failLease(db, itemInbox, delivery, {
          retryAfter: options.retryAfter,
          lastError,
        })
      }),
      exhaust: Effect.fn("IngestItemQueue.exhaust")(function* (delivery) {
        const db = yield* Db
        return yield* exhaustLease(db, itemInbox, delivery)
      }),
      prune: Effect.fn("IngestItemQueue.prune")(function* (before, batchSize = 1000) {
        const db = yield* Db
        return yield* deleteInBatches(
          db,
          itemInbox,
          sql`${eq(itemInbox.state, "failed")} and ${lt(itemInbox.availableAt, before)}`,
          batchSize,
        )
      }),
    }),
  )
}
