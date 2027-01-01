import type {
  EventId,
  EventTypeSchema,
  LevelSchema,
  Location,
  PerformanceProblemEvidenceData,
  PerformanceProblemEvidenceDisplay,
  PerformanceProblemType,
  TraceId,
} from "@watchpost/events/interfaces"
import type {
  CorruptError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/failure"
import type { Db, TxDb } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import type { Cursor, Page } from "@watchpost/wire"
import { Context, Layer, type Effect, type Option } from "effect"

import type { EventTable } from "./event-table.ts"
import { expireSnoozes } from "./ignore.ts"
import { listIssues } from "./list/query.ts"
import { listMergedIssues, mergeIssues, resolveIssueId, unmergeIssue } from "./merge.ts"
import type {
  Issue,
  IssueCategory,
  IssueId,
  IssueMergeResult,
  IssueOccurrence,
  IssuePriority,
  IssueResolution,
  IssueSort,
  IssueStatus,
  IssueTagSort,
  IssueTagSuggestion,
  IssueTags,
  IssueTrendRange,
  IssueType,
  MergedIssue,
  SavedIssueView,
  SavedIssueViewInput,
} from "./model.ts"
import {
  listIssueOccurrences,
  pruneIssueOccurrences,
  recordIssueOccurrence,
} from "./occurrences.ts"
import { recordIssue } from "./record.ts"
import { recordIssueRelease } from "./releases.ts"
import { listIssueTags, listTagKeys, listTagValues } from "./tags.ts"
import {
  deleteIssue,
  getIssue,
  setIssueAssignee,
  setIssuePriority,
  setIssueStatus,
} from "./triage.ts"
import { createSavedView, deleteSavedView, listSavedViews, updateSavedView } from "./views.ts"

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
  readonly issueType: PerformanceProblemType
  readonly subtitle: string
  readonly evidenceData: PerformanceProblemEvidenceData
  readonly evidenceDisplay: readonly PerformanceProblemEvidenceDisplay[]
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
  readonly environments: readonly string[]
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
    ) => Effect.Effect<{ readonly issueId: IssueId; readonly isNew: boolean }, IssueError, TxDb>
    readonly recordOccurrence: (
      input: RecordOccurrenceInput,
    ) => Effect.Effect<boolean, IssueError, TxDb>
    readonly listOccurrences: (
      projectId: ProjectId,
      issueId: IssueId,
      options: ListOccurrencesOptions,
    ) => Effect.Effect<Page<IssueOccurrence>, IssueError, Db>
    readonly pruneOccurrences: (
      before: Date,
      batchSize: number,
    ) => Effect.Effect<number, IssueError, Db>
    readonly recordRelease: (input: IssueReleaseInput) => Effect.Effect<void, IssueError, TxDb>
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
    ) => Effect.Effect<{ readonly values: readonly IssueTagSuggestion[] }, IssueError, Db>
    readonly tagKeys: (
      projectId: ProjectId,
      search: Option.Option<string>,
      limit: number,
    ) => Effect.Effect<{ readonly keys: readonly IssueTagSuggestion[] }, IssueError, Db>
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
      ignore: Option.Option<IssueIgnoreInput>,
    ) => Effect.Effect<Issue, IssueError, TxDb>
    readonly expireSnoozes: (now: number) => Effect.Effect<number, IssueError, TxDb>
    readonly delete: (
      projectId: ProjectId,
      issueId: IssueId,
      actorId: string,
    ) => Effect.Effect<boolean, IssueError, TxDb>
    readonly setPriority: (
      projectId: ProjectId,
      issueId: IssueId,
      priority: IssuePriority,
      actorId: string,
    ) => Effect.Effect<Issue, IssueError, TxDb>
    readonly setAssignee: (
      projectId: ProjectId,
      issueId: IssueId,
      assigneeId: Option.Option<string>,
      actorId: string,
    ) => Effect.Effect<Issue, IssueError, TxDb>
    readonly resolveId: (
      projectId: ProjectId,
      issueId: IssueId,
    ) => Effect.Effect<IssueId, IssueError, Db>
    readonly merge: (
      projectId: ProjectId,
      issueIds: readonly IssueId[],
      actorId: string,
    ) => Effect.Effect<IssueMergeResult, IssueError, TxDb>
    readonly listMerged: (
      projectId: ProjectId,
      issueId: IssueId,
    ) => Effect.Effect<readonly MergedIssue[], IssueError, Db>
    readonly unmerge: (
      projectId: ProjectId,
      issueId: IssueId,
      mergedIssueId: IssueId,
      actorId: string,
    ) => Effect.Effect<Issue, IssueError, TxDb>
  }
>()("watchpost/issues/IssueStore") {
  static readonly layer = (events: EventTable) =>
    Layer.succeed(
      IssueStore,
      IssueStore.of({
        record: (input) => recordIssue(events, input),
        recordOccurrence: recordIssueOccurrence,
        listOccurrences: listIssueOccurrences,
        pruneOccurrences: pruneIssueOccurrences,
        recordRelease: recordIssueRelease,
        list: (projectId, options) => listIssues(events, projectId, options),
        tags: (projectId, issueId, options) => listIssueTags(events, projectId, issueId, options),
        tagValues: (projectId, key, search, limit) =>
          listTagValues(events, projectId, key, search, limit),
        tagKeys: (projectId, search, limit) => listTagKeys(events, projectId, search, limit),
        listViews: listSavedViews,
        createView: createSavedView,
        updateView: updateSavedView,
        deleteView: deleteSavedView,
        get: (projectId, issueId, options) => getIssue(events, projectId, issueId, options),
        setStatus: (projectId, issueId, status, actorId, resolution, ignore) =>
          setIssueStatus(events, projectId, issueId, status, actorId, resolution, ignore),
        expireSnoozes,
        delete: (projectId, issueId, actorId) => deleteIssue(events, projectId, issueId, actorId),
        setPriority: setIssuePriority,
        setAssignee: setIssueAssignee,
        resolveId: resolveIssueId,
        merge: (projectId, issueIds, actorId) => mergeIssues(events, projectId, issueIds, actorId),
        listMerged: listMergedIssues,
        unmerge: (projectId, issueId, mergedIssueId, actorId) =>
          unmergeIssue(events, projectId, issueId, mergedIssueId, actorId),
      }),
    )
}
