import type { Db } from "@watchpost/postgres"
import {
  EventSchema,
  FAILURE_FIELDS,
  type Cursor,
  type FailureCode,
  type EventId,
  IssueIdSchema,
  type Location,
  LocationSchema,
  type Page,
  type ProjectEvent,
  type ProjectId,
} from "@watchpost/interfaces"
import { GroupingResultSchema } from "@watchpost/grouping"
import { Context, type Effect, Schema } from "effect"

const STORE_FAILURE_CODES = [
  "Unavailable",
  "Corrupt",
  "NotFound",
] as const satisfies ReadonlyArray<FailureCode>

const StoreFailureCodeSchema = Schema.Literals(STORE_FAILURE_CODES)

export class StoreError extends Schema.TaggedError<StoreError, { readonly brand: unique symbol }>()(
  "StoreError",
  {
    ...FAILURE_FIELDS,
    code: StoreFailureCodeSchema,
    cause: Schema.Defect(),
  },
) {}

export class DuplicateEvent extends Schema.TaggedError<
  DuplicateEvent,
  { readonly brand: unique symbol }
>()("DuplicateEvent", { eventId: EventSchema.fields.event_id }) {}

export const GroupingSchema = Schema.Struct({
  ...GroupingResultSchema.fields,
  hash: Schema.String,
})

export const EventSummarySchema = Schema.Struct({
  event_id: EventSchema.fields.event_id,
  issue_id: IssueIdSchema,
  type: EventSchema.fields.type,
  level: EventSchema.fields.level,
  environment: EventSchema.fields.environment,
  release: EventSchema.fields.release,
  timestamp: EventSchema.fields.timestamp,
  received_at: Schema.Finite,
  title: Schema.String,
  location: Schema.optional(LocationSchema),
})

export type EventSummary = typeof EventSummarySchema.Type

export const StoredEventSchema = Schema.Struct({
  event: EventSchema,
  issue_id: IssueIdSchema,
  received_at: Schema.Finite,
  config_revision: Schema.Int,
  grouping: GroupingSchema,
})

export type StoredEvent = typeof StoredEventSchema.Type

export type EventMetadata = {
  readonly issueId: typeof IssueIdSchema.Type
  readonly receivedAt: number
  readonly configRevision: number
  readonly title: string
  readonly location: Location | undefined
  readonly grouping: typeof GroupingSchema.Type
}

export type ListOptions = {
  readonly limit: number
  readonly cursor?: Cursor | undefined
  readonly issueId?: typeof IssueIdSchema.Type | undefined
  readonly environment?: string | undefined
  readonly release?: string | undefined
  readonly start?: number | undefined
  readonly end?: number | undefined
}

/** @effect-expect-leaking Db */
export class EventStore extends Context.Service<
  EventStore,
  {
    readonly insert: (
      event: ProjectEvent,
      metadata: EventMetadata,
    ) => Effect.Effect<void, StoreError | DuplicateEvent, Db>
    readonly list: (
      projectId: ProjectId,
      options: ListOptions,
    ) => Effect.Effect<Page<EventSummary>, StoreError, Db>
    readonly get: (
      projectId: ProjectId,
      eventId: EventId,
    ) => Effect.Effect<StoredEvent, StoreError, Db>
  }
>()("watchpost/eventstore/EventStore") {}
