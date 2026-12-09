import type { Db } from "@watchpost/postgres"
import {
  EventSchema,
  LevelSchema,
  LocationSchema,
  RawEventSchema,
  type Location,
  type ProjectEvent,
  type EventId,
} from "@watchpost/events/interfaces"
import { FAILURE_FIELDS, type Cursor, type FailureCode, type Page } from "@watchpost/model"

import { IssueIdSchema } from "@watchpost/issues/model"
import { type ProjectId } from "@watchpost/projects/model"
import { Context, type Effect, type Option, Schema } from "effect"

const STORE_FAILURE_CODES = [
  "Unavailable",
  "Corrupt",
  "NotFound",
] as const satisfies readonly FailureCode[]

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
  strategy: Schema.Literal("stacktrace:2026-12-03"),
  source: Schema.Literals(["default", "custom", "hybrid"]),
  components: Schema.Array(Schema.String),
  hash: Schema.String,
})

export const EventSummarySchema = Schema.Struct({
  event_id: EventSchema.fields.event_id,
  issue_id: IssueIdSchema,
  type: EventSchema.fields.type,
  level: Schema.OptionFromNullOr(LevelSchema),
  environment: Schema.OptionFromNullOr(Schema.String),
  release: Schema.OptionFromNullOr(Schema.String),
  timestamp: EventSchema.fields.timestamp,
  received_at: Schema.Finite,
  title: Schema.String,
  location: Schema.OptionFromNullOr(LocationSchema),
})

export type EventSummary = typeof EventSummarySchema.Type

export const StoredEventSchema = Schema.Struct({
  event: EventSchema,
  raw: RawEventSchema,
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
  readonly location: Option.Option<Location>
  readonly grouping: typeof GroupingSchema.Type
}

type IssueEventEdge = {
  readonly eventId: EventId
  readonly release: Option.Option<string>
  readonly timestamp: number
}

export type IssueEventSelection = {
  readonly first: Option.Option<IssueEventEdge>
  readonly latest: Option.Option<IssueEventEdge>
  readonly selected: Option.Option<StoredEvent>
  readonly previous: Option.Option<EventId>
  readonly next: Option.Option<EventId>
}

type EventFilters = {
  readonly environment: Option.Option<string>
  readonly release: Option.Option<string>
  readonly start: Option.Option<number>
  readonly end: Option.Option<number>
}

export type ListOptions = EventFilters & {
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
  readonly issueId: Option.Option<typeof IssueIdSchema.Type>
}

export type IssueEventOptions = EventFilters & { readonly eventId: Option.Option<EventId> }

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
    readonly selectIssueEvent: (
      projectId: ProjectId,
      issueId: typeof IssueIdSchema.Type,
      options: IssueEventOptions,
    ) => Effect.Effect<IssueEventSelection, StoreError, Db>
    readonly get: (
      projectId: ProjectId,
      eventId: EventId,
    ) => Effect.Effect<StoredEvent, StoreError, Db>
    readonly prune: (before: Date) => Effect.Effect<number, StoreError, Db>
  }
>()("watchpost/eventstore/EventStore") {}
