import type { Event, RawEvent } from "@watchpost/events/interfaces"
import type { CorruptError, InvalidError, UnavailableError } from "@watchpost/failure"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Context, type Effect, type Option } from "effect"

import type { TraceId, TraceSpan } from "./model.ts"

export type TraceStoreError = CorruptError | InvalidError | UnavailableError

/** @effect-expect-leaking Db */
export class TraceStore extends Context.Service<
  TraceStore,
  {
    readonly recordTransaction: (input: {
      readonly projectId: ProjectId
      readonly event: Event
      readonly raw: RawEvent
      readonly receivedAt: number
    }) => Effect.Effect<{ readonly created: boolean }, TraceStoreError, Db>
    readonly getTrace: (
      projectId: ProjectId,
      traceId: TraceId,
    ) => Effect.Effect<Option.Option<readonly TraceSpan[]>, TraceStoreError, Db>
    readonly prune: (before: Date, batchSize: number) => Effect.Effect<number, TraceStoreError, Db>
  }
>()("watchpost/traces/TraceStore") {}
