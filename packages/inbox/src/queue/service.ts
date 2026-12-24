import type { CorruptError, Failure, UnavailableError } from "@watchpost/failure"
import type { Db, TxDb } from "@watchpost/postgres"
import { Context, type Effect, type Option } from "effect"

import type { IngestItemPayload } from "./item-model.ts"
import type { EventPayload, EventTopic } from "./model.ts"

export type IngestError = CorruptError | UnavailableError

export type Delivery = {
  readonly id: string
  readonly token: string
  readonly attempts: number
  readonly payload: EventPayload
}

export type ItemDelivery = {
  readonly id: string
  readonly token: string
  readonly attempts: number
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
    readonly insert: (payload: EventPayload) => Effect.Effect<boolean, IngestError>
    readonly claim: (
      topic: EventTopic,
      leaseSeconds: number,
      limit?: number,
    ) => Effect.Effect<readonly Delivery[], IngestError>
    readonly complete: (
      topic: EventTopic,
      delivery: Delivery,
    ) => Effect.Effect<boolean, IngestError, TxDb>
    readonly fail: (
      topic: EventTopic,
      delivery: Delivery,
      options: { readonly retryAfter: Option.Option<number>; readonly failure: Failure },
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
    readonly insert: (input: EnqueueItemInput) => Effect.Effect<void, IngestError>
    readonly claim: (
      leaseSeconds: number,
      limit?: number,
    ) => Effect.Effect<readonly ItemDelivery[], IngestError>
    readonly complete: (delivery: ItemDelivery) => Effect.Effect<boolean, IngestError, TxDb>
    readonly fail: (
      delivery: ItemDelivery,
      options: { readonly retryAfter: Option.Option<number>; readonly failure: Failure },
    ) => Effect.Effect<boolean, IngestError, Db>
    readonly exhaust: (delivery: ItemDelivery) => Effect.Effect<boolean, IngestError, Db>
    readonly prune: (before: Date, batchSize?: number) => Effect.Effect<number, IngestError, Db>
  }
>()("watchpost/ingest/IngestItemQueue") {}
