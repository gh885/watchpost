import {
  CurrentActor,
  CurrentProject,
  type CreateSavedViewArgs,
  type DeleteIssueArgs,
  type DeleteSavedViewArgs,
  type GetIssueArgs,
  type ListIssuesArgs,
  type IssueTagsArgs,
  type ListIssueActivityArgs,
  type SelectIssueEventArgs,
  type SetIssueAssigneeArgs,
  type SetIssuePriorityArgs,
  type SetIssuesPriorityArgs,
  type SetIssuesStatusArgs,
  type SetIssueStatusArgs,
  type TagValuesArgs,
  type UpdateSavedViewArgs,
} from "@watchpost/contract"
import { EventStore } from "@watchpost/eventstore/service"
import { IssueStore, type IssueError } from "@watchpost/issues/service"
import { Database, type Db } from "@watchpost/postgres"
import { ReleaseStore } from "@watchpost/releases/service"
import { DateTime, Effect, Option } from "effect"

import { requireScope } from "../auth/scopes.ts"
import { PageSize } from "../http/pagination.ts"

const storeTransaction = <A>(effect: Effect.Effect<A, IssueError, Db>) =>
  Database.use((database) => database.transaction(effect))

export const listIssues = Effect.fn("issues.list")(function* ({ query }: ListIssuesArgs) {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const releases = yield* ReleaseStore
  const pageSize = yield* PageSize
  const environments = Option.filter(
    Option.fromUndefinedOr(query.environment),
    (environment) => environment !== "",
  )
  const release = yield* Option.match(Option.fromUndefinedOr(query.release), {
    onNone: () => Effect.succeedNone,
    onSome: (version) => releases.find(projectId, version),
  })
  if (Option.isNone(release) && query.release !== undefined)
    return { issues: [], nextCursor: Option.none() }
  const issues = yield* store.list(projectId, {
    status: Option.fromUndefinedOr(query.status),
    releaseId: release,
    search: Option.fromUndefinedOr(query.search),
    level: Option.fromUndefinedOr(query.level),
    environments: Option.some([...(query.environments ?? []), ...Option.toArray(environments)]),
    sort: Option.fromUndefinedOr(query.sort),
    trend: Option.fromUndefinedOr(query.trend),
    start: Option.fromUndefinedOr(query.start),
    end: Option.fromUndefinedOr(query.end),
    cursor: Option.fromUndefinedOr(query.cursor),
    limit: query.limit ?? pageSize,
  })
  return { issues: issues.items, nextCursor: issues.nextCursor }
})

export const getIssueTagValues = Effect.fn("issues.tagValues")(function* ({
  query,
}: TagValuesArgs) {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const result = yield* store.tagValues(
    projectId,
    query.key,
    Option.fromUndefinedOr(query.search),
    query.limit ?? 20,
  )
  return { values: result.values }
})

export const listIssueTags = Effect.fn("issues.tags")(function* ({ params, query }: IssueTagsArgs) {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  yield* Effect.annotateCurrentSpan({ issueId: params.issueId, key: query.key, sort: query.sort })
  return yield* store.tags(projectId, params.issueId, {
    environment: Option.fromUndefinedOr(query.environment),
    start: Option.fromUndefinedOr(query.start),
    end: Option.fromUndefinedOr(query.end),
    key: Option.fromUndefinedOr(query.key),
    search: Option.fromUndefinedOr(query.search),
    sort: query.sort ?? "-count",
    limit: query.limit ?? 50,
    offset: query.offset ?? 0,
  })
})

export const listSavedViews = Effect.fn("issues.listViews")(function* () {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  const views = yield* store.listViews(projectId, actorId)
  return { views }
})

export const createSavedView = Effect.fn("issues.createView")(function* ({
  payload,
}: CreateSavedViewArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  const view = yield* store.createView(projectId, actorId, payload)
  return view
})

export const updateSavedView = Effect.fn("issues.updateView")(function* ({
  params,
  payload,
}: UpdateSavedViewArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  yield* Effect.annotateCurrentSpan({ viewId: params.viewId })
  const view = yield* store.updateView(projectId, actorId, params.viewId, payload)
  return view
})

export const deleteSavedView = Effect.fn("issues.deleteView")(function* ({
  params,
}: DeleteSavedViewArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  yield* Effect.annotateCurrentSpan({ viewId: params.viewId })
  const result = yield* store.deleteView(projectId, actorId, params.viewId)
  return { deleted: result.deleted }
})

export const setIssuePriority = Effect.fn("issues.setPriority")(function* ({
  params,
  payload,
}: SetIssuePriorityArgs) {
  yield* requireScope("event:write")
  const store = yield* IssueStore
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  yield* Effect.annotateCurrentSpan({ issueId: params.issueId, priority: payload.priority })
  return yield* store
    .setPriority(projectId, params.issueId, payload.priority, actorId)
    .pipe(storeTransaction)
})

export const setIssueAssignee = Effect.fn("issues.setAssignee")(function* ({
  params,
  payload,
}: SetIssueAssigneeArgs) {
  yield* requireScope("event:write")
  const store = yield* IssueStore
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  yield* Effect.annotateCurrentSpan({ issueId: params.issueId })
  return yield* store
    .setAssignee(projectId, params.issueId, Option.fromNullOr(payload.assigneeId), actorId)
    .pipe(storeTransaction)
})

export const setIssuesStatus = Effect.fn("issues.setStatuses")(function* ({
  payload,
}: SetIssuesStatusArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  const ids = [...new Set(payload.issueIds)]
  yield* Effect.annotateCurrentSpan({ issueIds: ids.length, status: payload.status })
  yield* Effect.forEach(
    ids,
    (issueId) => store.setStatus(projectId, issueId, payload.status, actorId, Option.none()),
    { concurrency: 1, discard: true },
  ).pipe(storeTransaction)
  return { updated: ids.length }
})

export const setIssuesPriority = Effect.fn("issues.setPriorities")(function* ({
  payload,
}: SetIssuesPriorityArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const ids = [...new Set(payload.issueIds)]
  const actorId = yield* CurrentActor
  yield* Effect.annotateCurrentSpan({ issueIds: ids.length, priority: payload.priority })
  yield* Effect.forEach(
    ids,
    (issueId) => store.setPriority(projectId, issueId, payload.priority, actorId),
    { concurrency: 1, discard: true },
  ).pipe(storeTransaction)
  return { updated: ids.length }
})

export const selectIssueEvent = Effect.fn("issues.selectEvent")(function* ({
  params,
  query,
}: SelectIssueEventArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const projectId = yield* CurrentProject
  yield* Effect.annotateCurrentSpan({ issueId: params.issueId, eventId: query.eventId })
  const selection = yield* store.selectIssueEvent(projectId, params.issueId, {
    eventId: Option.fromUndefinedOr(query.eventId),
    environment: Option.fromUndefinedOr(query.environment),
    release: Option.fromUndefinedOr(query.release),
    start: Option.fromUndefinedOr(query.start),
    end: Option.fromUndefinedOr(query.end),
  })
  return {
    first: selection.first,
    latest: selection.latest,
    selected: selection.selected,
    previous: selection.previous,
    next: selection.next,
  }
})

export const listIssueActivity = Effect.fn("issues.activity")(function* ({
  params,
  query,
}: ListIssueActivityArgs) {
  yield* requireScope("event:read")
  const store = yield* IssueStore
  const projectId = yield* CurrentProject
  const pageSize = yield* PageSize
  yield* Effect.annotateCurrentSpan({ issueId: params.issueId })
  const page = yield* store.listStatusActivity(
    projectId,
    params.issueId,
    query.limit ?? pageSize,
    Option.fromUndefinedOr(query.cursor),
  )
  return { activities: page.items, nextCursor: page.nextCursor }
})

export const getIssue = Effect.fn("issues.get")(function* ({ params, query }: GetIssueArgs) {
  yield* requireScope("event:read")
  const store = yield* IssueStore
  const projectId = yield* CurrentProject
  yield* Effect.annotateCurrentSpan({ issueId: params.issueId })
  const issue = yield* store.get(projectId, params.issueId, {
    environment: Option.fromUndefinedOr(query.environment),
    release: Option.fromUndefinedOr(query.release),
    start: Option.fromUndefinedOr(query.start),
    end: Option.fromUndefinedOr(query.end),
    trend: Option.fromUndefinedOr(query.trend),
  })
  return issue
})

export const setIssueStatus = Effect.fn("issues.setStatus")(function* ({
  params,
  payload,
}: SetIssueStatusArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const actorId = yield* CurrentActor
  yield* Effect.annotateCurrentSpan({ issueId: params.issueId, status: payload.status })
  const now = yield* DateTime.now
  const resolution =
    payload.resolvedInNextRelease === true
      ? Option.some({
          type: "in_next_release" as const,
          anchorAt: DateTime.toEpochMillis(now) / 1000,
        })
      : Option.none()
  return yield* store
    .setStatus(projectId, params.issueId, payload.status, actorId, resolution)
    .pipe(storeTransaction)
})

export const deleteIssue = Effect.fn("issues.delete")(function* ({ params }: DeleteIssueArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const actorId = yield* CurrentActor
  yield* Effect.annotateCurrentSpan({ issueId: params.issueId })
  const deleted = yield* store.delete(projectId, params.issueId, actorId).pipe(storeTransaction)
  return { deleted }
})
