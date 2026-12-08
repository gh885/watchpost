import { FAILURE_FIELDS, type Failure, type FailureCode } from "@watchpost/interfaces"
import type { Db } from "@watchpost/postgres"
import { Context, type Effect, type Option, Schema } from "effect"
import type { EventPayload } from "./event-payload.ts"

const QUEUE_FAILURE_CODES = [
  "Unavailable",
  "Corrupt",
  "LeaseLost",
] as const satisfies readonly FailureCode[]

const QueueFailureCodeSchema = Schema.Literals(QUEUE_FAILURE_CODES)

export class IngestError extends Schema.TaggedError<
  IngestError,
  { readonly brand: unique symbol }
>()("IngestError", {
  ...FAILURE_FIELDS,
  code: QueueFailureCodeSchema,
  cause: Schema.Defect(),
}) {}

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
  }
>()("watchpost/ingest/IngestQueue") {}
