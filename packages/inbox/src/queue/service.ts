import type { CorruptError, Failure, UnavailableError } from "@watchpost/failure"
import type { Db, TxDb } from "@watchpost/postgres"
import { Context, type Effect, type Option } from "effect"

import type { EventPayload } from "./model.ts"

export type IngestError = CorruptError | UnavailableError

export type Delivery = {
  readonly id: string
  readonly token: string
  readonly attempts: number
  readonly payload: EventPayload
}

export type PruneInboxResult = {
  readonly inbox: number
  readonly dedup: number
}

export class IngestQueue extends Context.Service<
  IngestQueue,
  {
    readonly insert: (payload: EventPayload) => Effect.Effect<boolean, IngestError>
    readonly claim: (
      leaseSeconds: number,
      limit?: number,
    ) => Effect.Effect<readonly Delivery[], IngestError>
    readonly complete: (delivery: Delivery) => Effect.Effect<boolean, IngestError, TxDb>
    readonly fail: (
      delivery: Delivery,
      options: { readonly retryAfter: Option.Option<number>; readonly failure: Failure },
    ) => Effect.Effect<boolean, IngestError, Db>
    readonly exhaust: (delivery: Delivery) => Effect.Effect<boolean, IngestError, Db>
    readonly prune: (
      before: Date,
      batchSize?: number,
    ) => Effect.Effect<PruneInboxResult, IngestError, Db>
  }
>()("watchpost/ingest/IngestQueue") {}
