import type { CorruptError, Failure, UnavailableError } from "@watchpost/failure"
import type { Db, TxDb } from "@watchpost/postgres"
import { Context, type Effect, type Option } from "effect"

import type { IngestItemPayload } from "./item-model.ts"
import type { EventPayload, EventTopic } from "./model.ts"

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

export type ItemDelivery = Omit<Delivery, "payload"> & {
  readonly payload: IngestItemPayload
  readonly blob: Option.Option<Uint8Array>
}

export type EnqueueItemInput = {
  readonly payload: IngestItemPayload
  readonly blob?: Uint8Array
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
>()("watchpost/ingest/IngestQueue") {}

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
>()("watchpost/ingest/IngestItemQueue") {}
