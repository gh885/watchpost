import type { Failure } from "@watchpost/failure"
import {
  Db,
  TxDb,
  atDatabase,
  atDecode,
  claimLeaseBatch,
  deleteInBatches,
  deleteLease,
  exhaustLease,
  failLease,
  toDate,
} from "@watchpost/postgres"
import { eq, lt, sql } from "drizzle-orm"
import { Context, Effect, Layer, Option, Schema } from "effect"

import { corruptPayloadFailure, encodeIngestFailure } from "./claim.ts"
import type { Delivery, IngestError } from "./ingest-queue.ts"
import { IngestItemPayloadSchema, type IngestItemPayload } from "./model.ts"
import { itemInbox, itemInboxColumns } from "./schema.ts"

const encodeItemPayload = Schema.encodeEffect(IngestItemPayloadSchema)
const decodeItemInbox = Schema.decodeUnknownOption(itemInboxColumns)

type FailOptions = {
  readonly retryAfter: Option.Option<number>
  readonly failure: Failure
}

export type EnqueueItemInput =
  | {
      readonly payload: Extract<IngestItemPayload, { kind: "attachment" }>
      readonly blob: Uint8Array
    }
  | { readonly payload: Exclude<IngestItemPayload, { kind: "attachment" }>; readonly blob?: never }

type ClaimedItem = Pick<Delivery, "id" | "attempts"> & EnqueueItemInput
export type ItemDelivery = Omit<Delivery, "payload"> & EnqueueItemInput

const decodeItem = (raw: unknown) =>
  Option.flatMap(
    decodeItemInbox(raw),
    ({ id, attempts, payload, blob }): Option.Option<ClaimedItem> => {
      if (payload.kind === "attachment") {
        return Option.map(blob, (data) => ({ id, attempts, payload, blob: data }))
      }
      return Option.isNone(blob) ? Option.some({ id, attempts, payload }) : Option.none()
    },
  )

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
        return yield* claimLeaseBatch(
          db,
          itemInbox,
          leaseSeconds,
          limit ?? 1,
          decodeItem,
          corruptPayloadFailure,
        )
      }),
      complete: Effect.fn("IngestItemQueue.complete")(function* (delivery) {
        const db = yield* TxDb
        return yield* deleteLease(db, itemInbox, delivery)
      }),
      fail: Effect.fn("IngestItemQueue.fail")(function* (delivery, options) {
        const lastError = yield* encodeIngestFailure(options.failure)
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
