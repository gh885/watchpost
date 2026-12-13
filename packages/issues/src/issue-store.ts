import type { EventId, EventTypeSchema, LevelSchema, Location } from "@watchpost/events/interfaces"
import { type CorruptError, type NotFoundError, type UnavailableError } from "@watchpost/failure"
import { type Cursor, type Page } from "@watchpost/wire"
import {
  type Issue,
  type IssueId,
  type IssuePriority,
  type IssueSort,
  type IssueStatus,
  type IssueTagSort,
  type IssueTrendRange,
  type IssueTags,
  type SavedIssueView,
  type SavedIssueViewInput,
  type StatusActivity,
} from "./model.ts"
import { type ProjectId } from "@watchpost/projects/model"

import type { Db } from "@watchpost/postgres"
import { Context, type Effect, type Option } from "effect"

export type IssueError = CorruptError | NotFoundError | UnavailableError

export type RecordInput = {
  readonly projectId: ProjectId
  readonly type: typeof EventTypeSchema.Type
  readonly hash: string
  readonly strategy: string
  readonly eventId: EventId
  readonly title: string
  readonly location: Option.Option<Location>
  readonly level: Option.Option<typeof LevelSchema.Type>
  readonly timestamp: number
  readonly release: Option.Option<{ readonly createdAt: number }>
}

type IssueResolution = {
  readonly type: "in_next_release" | "in_release"
  readonly anchorAt: number
}

export type IssueReleaseInput = {
  readonly issueId: IssueId
  readonly releaseId: string
  readonly environment: string
  readonly timestamp: number
}

export type IssueTagsOptions = {
  readonly environment: Option.Option<string>
  readonly start: Option.Option<number>
  readonly end: Option.Option<number>
  readonly key: Option.Option<string>
  readonly search: Option.Option<string>
  readonly sort: IssueTagSort
  readonly limit: number
  readonly offset: number
}

export type IssueDetailOptions = {
  readonly environment: Option.Option<string>
  readonly release: Option.Option<string>
  readonly trend: Option.Option<IssueTrendRange>
  readonly start: Option.Option<number>
  readonly end: Option.Option<number>
}

export type ListOptions = {
  readonly status: Option.Option<IssueStatus>
  readonly releaseId: Option.Option<string>
  readonly search: Option.Option<string>
  readonly level: Option.Option<typeof LevelSchema.Type>
  readonly environments: Option.Option<readonly string[]>
  readonly sort: Option.Option<IssueSort>
  readonly trend: Option.Option<IssueTrendRange>
  readonly start: Option.Option<number>
  readonly end: Option.Option<number>
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
}

/** @effect-expect-leaking Db */
export class IssueStore extends Context.Service<
  IssueStore,
  {
    readonly record: (
      input: RecordInput,
    ) => Effect.Effect<{ readonly issueId: IssueId; readonly isNew: boolean }, IssueError, Db>
    readonly recordRelease: (input: IssueReleaseInput) => Effect.Effect<void, IssueError, Db>
    readonly forgetReleases: (
      releaseIds: readonly string[],
    ) => Effect.Effect<number, IssueError, Db>
    readonly list: (
      projectId: ProjectId,
      options: ListOptions,
    ) => Effect.Effect<Page<Issue>, IssueError, Db>
    readonly tags: (
      projectId: ProjectId,
      issueId: IssueId,
      options: IssueTagsOptions,
    ) => Effect.Effect<IssueTags, IssueError, Db>
    readonly tagValues: (
      projectId: ProjectId,
      key: string,
      search: Option.Option<string>,
      limit: number,
    ) => Effect.Effect<
      {
        readonly values: readonly {
          readonly value: string
          readonly count: number
        }[]
      },
      IssueError,
      Db
    >
    readonly listViews: (
      projectId: ProjectId,
      ownerId: string,
    ) => Effect.Effect<readonly SavedIssueView[], IssueError, Db>
    readonly createView: (
      projectId: ProjectId,
      ownerId: string,
      input: SavedIssueViewInput,
    ) => Effect.Effect<SavedIssueView, IssueError, Db>
    readonly updateView: (
      projectId: ProjectId,
      ownerId: string,
      viewId: string,
      input: SavedIssueViewInput,
    ) => Effect.Effect<SavedIssueView, IssueError, Db>
    readonly deleteView: (
      projectId: ProjectId,
      ownerId: string,
      viewId: string,
    ) => Effect.Effect<{ readonly deleted: boolean }, IssueError, Db>
    readonly listStatusActivity: (
      projectId: ProjectId,
      issueId: IssueId,
      limit: number,
      cursor: Option.Option<Cursor>,
    ) => Effect.Effect<Page<StatusActivity>, IssueError, Db>
    readonly get: (
      projectId: ProjectId,
      issueId: IssueId,
      options: IssueDetailOptions,
    ) => Effect.Effect<Issue, IssueError, Db>
    readonly setStatus: (
      projectId: ProjectId,
      issueId: IssueId,
      status: IssueStatus,
      actorId: string,
      resolution: Option.Option<IssueResolution>,
    ) => Effect.Effect<Issue, IssueError, Db>
    readonly delete: (
      projectId: ProjectId,
      issueId: IssueId,
      actorId: string,
    ) => Effect.Effect<boolean, IssueError, Db>
    readonly setPriority: (
      projectId: ProjectId,
      issueId: IssueId,
      priority: IssuePriority,
      actorId: string,
    ) => Effect.Effect<Issue, IssueError, Db>
    readonly setAssignee: (
      projectId: ProjectId,
      issueId: IssueId,
      assigneeId: Option.Option<string>,
      actorId: string,
    ) => Effect.Effect<Issue, IssueError, Db>
  }
>()("watchpost/issues/IssueStore") {}
