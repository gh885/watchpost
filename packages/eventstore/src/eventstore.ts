import type { Db } from "@watchpost/postgres"
import {
  EventSchema,
  type Location,
  type ProjectEvent,
  type EventId,
} from "@watchpost/events/interfaces"
import { FAILURE_FIELDS, failureCodeSchema, type Cursor, type Page } from "@watchpost/model"

import type { IssueIdSchema } from "@watchpost/issues/model"
import { type ProjectId } from "@watchpost/projects/model"
import { Context, type Effect, type Option, Schema } from "effect"
import { type EventSummary, type Grouping, type StoredEvent } from "./model.ts"

export { EventSummarySchema, GroupingSchema, StoredEventSchema } from "./model.ts"
export type { EventSummary, Grouping, StoredEvent } from "./model.ts"

export class StoreError extends Schema.TaggedError<StoreError, { readonly brand: unique symbol }>()(
  "StoreError",
  {
    ...FAILURE_FIELDS,
    code: failureCodeSchema(["Unavailable", "Corrupt", "NotFound"]),
    cause: Schema.Defect(),
  },
) {}

export class DuplicateEvent extends Schema.TaggedError<
  DuplicateEvent,
  { readonly brand: unique symbol }
>()("DuplicateEvent", { eventId: EventSchema.fields.event_id }) {}

export type EventMetadata = {
  readonly issueId: typeof IssueIdSchema.Type
  readonly receivedAt: number
  readonly configRevision: number
  readonly title: string
  readonly location: Option.Option<Location>
  readonly grouping: Grouping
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
    readonly writeBody: (
      event: ProjectEvent,
      receivedAt: number,
    ) => Effect.Effect<void, StoreError, Db>
    readonly prune: (
      before: Date,
      batchSize: number,
    ) => Effect.Effect<{ readonly events: number; readonly nodes: number }, StoreError, Db>
  }
>()("watchpost/eventstore/EventStore") {}
