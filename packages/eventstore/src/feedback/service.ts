import type { EventId } from "@watchpost/events/interfaces"
import type { IssueId } from "@watchpost/issues"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import type { Cursor, Page } from "@watchpost/wire"
import { Context, type Effect, type Option } from "effect"

import type { StoreError } from "../service.ts"
import type { FeedbackId, FeedbackSource, FeedbackStatus, UserFeedback } from "./model.ts"

export type SaveFeedbackInput = {
  readonly projectId: ProjectId
  readonly eventId: EventId
  readonly associatedEventId: Option.Option<EventId>
  readonly source: FeedbackSource
  readonly name: Option.Option<string>
  readonly email: Option.Option<string>
  readonly message: string
  readonly url: Option.Option<string>
  readonly environment: Option.Option<string>
  readonly release: Option.Option<string>
  readonly timestamp: number
  readonly receivedAt: number
}

export type SaveFeedbackResult = {
  readonly kind: "created" | "updated" | "duplicate" | "conflict"
  readonly feedback: UserFeedback
}

export type ListFeedbackOptions = {
  readonly status: Option.Option<FeedbackStatus>
  readonly environment: Option.Option<string>
  readonly issueId: Option.Option<IssueId>
  readonly eventId: Option.Option<EventId>
  readonly query: Option.Option<string>
  readonly start: Option.Option<number>
  readonly end: Option.Option<number>
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
}

/** @effect-expect-leaking Db */
export class UserFeedbackStore extends Context.Service<
  UserFeedbackStore,
  {
    readonly save: (input: SaveFeedbackInput) => Effect.Effect<SaveFeedbackResult, StoreError, Db>
    readonly attachIssue: (
      projectId: ProjectId,
      eventId: EventId,
      issueId: IssueId,
      environment: Option.Option<string>,
    ) => Effect.Effect<number, StoreError, Db>
    readonly list: (
      projectId: ProjectId,
      options: ListFeedbackOptions,
    ) => Effect.Effect<Page<UserFeedback>, StoreError, Db>
    readonly countByIssue: (
      projectId: ProjectId,
      issueId: IssueId,
    ) => Effect.Effect<number, StoreError, Db>
    readonly setStatus: (
      projectId: ProjectId,
      feedbackId: FeedbackId,
      status: FeedbackStatus,
    ) => Effect.Effect<UserFeedback, StoreError, Db>
    readonly remove: (
      projectId: ProjectId,
      feedbackId: FeedbackId,
    ) => Effect.Effect<void, StoreError, Db>
    readonly prune: (before: Date, batchSize: number) => Effect.Effect<number, StoreError, Db>
  }
>()("watchpost/eventstore/UserFeedbackStore") {}
