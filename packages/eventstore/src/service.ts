import {
  EventSchema,
  type EventId,
  type Location,
  type ProjectEvent,
} from "@watchpost/events/interfaces"
import type {
  CorruptError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/failure"
import type { IssueId } from "@watchpost/issues"
import type { Db, TxDb } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import type { Cursor, Page } from "@watchpost/wire"
import { Context, type Effect, type Option, Schema } from "effect"

import type { EventSummary, Grouping, StoredEvent, TraceError } from "./events/model.ts"

export type StoreError = CorruptError | InvalidError | NotFoundError | UnavailableError

export class DuplicateEvent extends Schema.TaggedError<
  DuplicateEvent,
  { readonly brand: unique symbol }
>()("DuplicateEvent", { eventId: EventSchema.fields.event_id }) {}

export type EventMetadata = {
  readonly issueId: IssueId
  readonly receivedAt: number
  readonly configRevision: number
  readonly title: string
  readonly location: Option.Option<Location>
  readonly grouping: Grouping
}

export type IssueEventEdge = {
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

export type EventFilters = {
  readonly environment: Option.Option<string>
  readonly release: Option.Option<string>
  readonly start: Option.Option<number>
  readonly end: Option.Option<number>
  readonly query: Option.Option<string>
}

export type ListOptions = EventFilters & {
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
  readonly issueId: Option.Option<IssueId>
}

export type IssueEventOptions = EventFilters & { readonly eventId: Option.Option<EventId> }

export {
  AttachmentStore,
  type DownloadedAttachment,
  type ListIssueAttachmentsOptions,
  type SaveAttachmentInput,
} from "./attachments/service.ts"
export {
  UserFeedbackStore,
  type ListFeedbackOptions,
  type SaveFeedbackInput,
  type SaveFeedbackResult,
} from "./feedback/service.ts"

/** @effect-expect-leaking Db */
export class EventStore extends Context.Service<
  EventStore,
  {
    readonly insert: (
      event: ProjectEvent,
      metadata: EventMetadata,
    ) => Effect.Effect<void, StoreError | DuplicateEvent, TxDb>
    readonly list: (
      projectId: ProjectId,
      options: ListOptions,
    ) => Effect.Effect<Page<EventSummary>, StoreError, Db>
    readonly selectIssueEvent: (
      projectId: ProjectId,
      issueId: IssueId,
      options: IssueEventOptions,
    ) => Effect.Effect<IssueEventSelection, StoreError, Db>
    readonly get: (
      projectId: ProjectId,
      eventId: EventId,
    ) => Effect.Effect<StoredEvent, StoreError, Db>
    readonly listByTrace: (
      projectIds: readonly ProjectId[],
      traceId: string,
    ) => Effect.Effect<readonly TraceError[], StoreError, Db>
    readonly countByTraces: (
      projectIds: readonly ProjectId[],
      traceIds: readonly string[],
    ) => Effect.Effect<Readonly<Record<string, number>>, StoreError, Db>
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
