import {
  type CorruptError,
  type Failure,
  type LeaseLostError,
  type UnavailableError,
} from "@watchpost/model"
import type { Db } from "@watchpost/postgres"
import { Context, type Effect, type Option } from "effect"
import type { EventPayload } from "./event-payload.ts"

export type IngestError = CorruptError | LeaseLostError | UnavailableError

export type Delivery = {
  readonly id: string
  readonly token: string
  readonly attempts: number
  readonly payload: EventPayload
}

export class IngestQueue extends Context.Service<
  IngestQueue,
  {
    readonly insert: (payload: EventPayload) => Effect.Effect<void, IngestError>
    readonly claim: (leaseSeconds: number) => Effect.Effect<Option.Option<Delivery>, IngestError>
    readonly complete: (delivery: Delivery) => Effect.Effect<void, IngestError, Db>
    readonly fail: (
      delivery: Delivery,
      options: { readonly retryAfter: Option.Option<number>; readonly failure: Failure },
    ) => Effect.Effect<void, IngestError>
    readonly exhaust: (delivery: Delivery) => Effect.Effect<void, IngestError>
    readonly prune: (before: Date) => Effect.Effect<number, IngestError, Db>
  }
>()("watchpost/ingest/IngestQueue") {}
