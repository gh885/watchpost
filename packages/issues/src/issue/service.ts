import type {
  EventId,
  EventTypeSchema,
  LevelSchema,
  Location,
  TraceId,
} from "@watchpost/events/interfaces"
import type {
  CorruptError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/failure"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import type { Cursor, Page } from "@watchpost/wire"
import { Context, type Effect, type Option } from "effect"

import type {
  Issue,
  IssueCategory,
  IssueEvidenceData,
  IssueEvidenceDisplay,
  IssueId,
  IssueMergeResult,
  IssueOccurrence,
  IssuePriority,
  IssueSort,
  IssueStatus,
  IssueTagSort,
  IssueTags,
  IssueTrendRange,
  IssueType,
  MergedIssue,
  PerformanceIssueType,
  SavedIssueView,
  SavedIssueViewInput,
} from "./model.ts"

export type IssueError = CorruptError | InvalidError | NotFoundError | UnavailableError

export type TimeWindowOptions = {
  readonly start: Option.Option<number>
  readonly end: Option.Option<number>
}

export type RecordInput = {
  readonly projectId: ProjectId
  readonly type: typeof EventTypeSchema.Type
  readonly issueCategory?: IssueCategory
  readonly issueType?: IssueType
  readonly hash: string
  readonly strategy: string
  readonly eventId: EventId
  readonly title: string
  readonly location: Option.Option<Location>
  readonly level: Option.Option<typeof LevelSchema.Type>
  readonly timestamp: number
  readonly environment: Option.Option<string>
  readonly release: Option.Option<{ readonly createdAt: number }>
  readonly userKey: Option.Option<string>
}

export type RecordOccurrenceInput = {
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly eventId: EventId
  readonly traceId: TraceId
  readonly issueType: PerformanceIssueType
  readonly subtitle: string
  readonly evidenceData: IssueEvidenceData
  readonly evidenceDisplay: readonly IssueEvidenceDisplay[]
  readonly environment: Option.Option<string>
  readonly release: Option.Option<string>
  readonly userKey: Option.Option<string>
  readonly timestamp: number
  readonly receivedAt: number
}

export type ListOccurrencesOptions = TimeWindowOptions & {
  readonly environment: Option.Option<string>
  readonly release: Option.Option<string>
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
}

type IssueResolution = {
  readonly type: "in_next_release" | "in_release"
  readonly anchorAt: number
}

export type IssueIgnoreInput = {
  readonly duration: Option.Option<number>
  readonly count: Option.Option<number>
  readonly window: Option.Option<number>
  readonly userCount: Option.Option<number>
  readonly userWindow: Option.Option<number>
}

export type IssueReleaseInput = {
  readonly issueId: IssueId
  readonly releaseId: string
  readonly environment: string
  readonly timestamp: number
}

export type IssueTagsOptions = TimeWindowOptions & {
  readonly environment: Option.Option<string>
  readonly key: Option.Option<string>
  readonly search: Option.Option<string>
  readonly sort: IssueTagSort
  readonly limit: number
  readonly offset: number
}

export type IssueDetailOptions = TimeWindowOptions & {
  readonly environment: Option.Option<string>
  readonly release: Option.Option<string>
  readonly trend: Option.Option<IssueTrendRange>
}

export type ListOptions = TimeWindowOptions & {
  readonly status: Option.Option<IssueStatus>
  readonly releaseId: Option.Option<string>
  readonly search: Option.Option<string>
  readonly level: Option.Option<typeof LevelSchema.Type>
  readonly environments: Option.Option<readonly string[]>
  readonly sort: Option.Option<IssueSort>
  readonly trend: Option.Option<IssueTrendRange>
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
    readonly recordOccurrence: (
      input: RecordOccurrenceInput,
    ) => Effect.Effect<boolean, IssueError, Db>
    readonly listOccurrences: (
      projectId: ProjectId,
      issueId: IssueId,
      options: ListOccurrencesOptions,
    ) => Effect.Effect<Page<IssueOccurrence>, IssueError, Db>
    readonly pruneOccurrences: (
      before: Date,
      batchSize: number,
    ) => Effect.Effect<number, IssueError, Db>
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
      { readonly values: readonly { readonly value: string; readonly count: number }[] },
      IssueError,
      Db
    >
    readonly tagKeys: (
      projectId: ProjectId,
      search: Option.Option<string>,
      limit: number,
    ) => Effect.Effect<
      { readonly keys: readonly { readonly value: string; readonly count: number }[] },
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
      ignore?: Option.Option<IssueIgnoreInput>,
    ) => Effect.Effect<Issue, IssueError, Db>
    readonly expireSnoozes: (now: number) => Effect.Effect<number, IssueError, Db>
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
    readonly resolveId: (
      projectId: ProjectId,
      issueId: IssueId,
    ) => Effect.Effect<IssueId, IssueError, Db>
    readonly merge: (
      projectId: ProjectId,
      issueIds: readonly IssueId[],
      actorId: string,
    ) => Effect.Effect<IssueMergeResult, IssueError, Db>
    readonly listMerged: (
      projectId: ProjectId,
      issueId: IssueId,
    ) => Effect.Effect<readonly MergedIssue[], IssueError, Db>
    readonly unmerge: (
      projectId: ProjectId,
      issueId: IssueId,
      mergedIssueId: IssueId,
      actorId: string,
    ) => Effect.Effect<Issue, IssueError, Db>
  }
>()("watchpost/issues/IssueStore") {}
