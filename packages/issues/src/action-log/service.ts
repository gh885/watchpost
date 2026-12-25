import type { CorruptError, UnavailableError } from "@watchpost/failure"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import type { IssueActivityCursor, Page } from "@watchpost/wire"
import { Context, type Effect, type Option } from "effect"

import type { IssueId } from "../issue/model.ts"
import type { ActionPosition, ActionSource, IssueAction, RecordedAction } from "./model.ts"

export type RecordActionInput = {
  readonly projectId: ProjectId
  readonly actorId: Option.Option<string>
  readonly source: ActionSource
  readonly action: IssueAction
  readonly idempotencyKey: Option.Option<string>
}

export type ReadOptions = {
  readonly cursor: Option.Option<ActionPosition>
  readonly limit: number
}

export type OccurrenceCountQuery = {
  readonly issueId: IssueId
  readonly since: number
  readonly environment: Option.Option<string>
}

export type ActionError = CorruptError | UnavailableError

/** @effect-expect-leaking Db */
export class ActionLog extends Context.Service<
  ActionLog,
  {
    readonly read: (
      options: ReadOptions,
    ) => Effect.Effect<readonly RecordedAction[], ActionError, Db>
    readonly listForIssue: (
      projectId: ProjectId,
      issueId: IssueId,
      limit: number,
      cursor: Option.Option<IssueActivityCursor>,
    ) => Effect.Effect<Page<RecordedAction, IssueActivityCursor>, ActionError, Db>
    readonly cursor: (name: string) => Effect.Effect<Option.Option<ActionPosition>, ActionError, Db>
    readonly countOccurrences: (
      issueId: IssueId,
      since: number,
      environment: Option.Option<string>,
    ) => Effect.Effect<number, ActionError, Db>
    readonly countOccurrencesBatch: (
      queries: readonly OccurrenceCountQuery[],
    ) => Effect.Effect<readonly number[], ActionError, Db>
    readonly advance: (
      name: string,
      position: ActionPosition,
    ) => Effect.Effect<void, ActionError, Db>
    readonly reset: (name: string) => Effect.Effect<boolean, ActionError, Db>
    readonly pruneOccurrences: (
      before: Date,
      batchSize?: number,
    ) => Effect.Effect<number, ActionError, Db>
  }
>()("watchpost/issues/ActionLog") {}
