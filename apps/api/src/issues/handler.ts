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
import { EventStore } from "@watchpost/eventstore"
import { type IssueTagSort, IssueStore, type IssueError } from "@watchpost/issues"
import { Database, type Db } from "@watchpost/postgres"
import { Effect, Option } from "effect"
import { PageSize } from "../http/pagination.ts"
import { requireScope } from "../auth/scopes.ts"
import { handleFailure } from "../http/problem.ts"

const storeTransaction = <A>(effect: Effect.Effect<A, IssueError, Db>) =>
  Effect.flatMap(Database, (database) => database.transaction(effect))

export const listIssues = Effect.fn("issues.list")(function* ({ query }: ListIssuesArgs) {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const pageSize = yield* PageSize
  const issues = yield* store.list(projectId, {
    status: Option.fromUndefinedOr(query.status),
    search: Option.fromUndefinedOr(query.search),
    level: Option.fromUndefinedOr(query.level),
    environments: Option.some([
      ...(query.environments ?? []),
      ...(query.environment === undefined || query.environment === "" ? [] : [query.environment]),
    ]),
    sort: Option.fromUndefinedOr(query.sort),
    trend: Option.fromUndefinedOr(query.trend),
    start: Option.fromUndefinedOr(query.start),
    end: Option.fromUndefinedOr(query.end),
    cursor: Option.fromUndefinedOr(query.cursor),
    limit: query.limit ?? pageSize,
  })
  return { issues: issues.items, nextCursor: issues.nextCursor }
}, handleFailure)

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
}, handleFailure)

const TAG_SORTS = ["count", "last_seen", "value"] as const

const parseTagSort = (value: string | undefined): IssueTagSort => {
  const raw = value ?? ""
  const descending = raw.startsWith("-")
  const field = descending ? raw.slice(1) : raw
  const match = TAG_SORTS.find((sort) => sort === field)
  if (match === undefined) return "-count"
  return `${descending ? "-" : ""}${match}` as IssueTagSort
}

export const listIssueTags = Effect.fn("issues.tags")(function* ({ params, query }: IssueTagsArgs) {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  return yield* store.tags(projectId, params.issueId, {
    environment: Option.fromUndefinedOr(query.environment),
    start: Option.fromUndefinedOr(query.start),
    end: Option.fromUndefinedOr(query.end),
    key: Option.fromUndefinedOr(query.key),
    search: Option.fromUndefinedOr(query.search),
    sort: parseTagSort(query.sort),
    limit: query.limit ?? 50,
    offset: query.offset ?? 0,
  })
}, handleFailure)

export const listSavedViews = Effect.fn("issues.listViews")(function* () {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  const views = yield* store.listViews(projectId, actorId)
  return { views }
}, handleFailure)

export const createSavedView = Effect.fn("issues.createView")(function* ({
  payload,
}: CreateSavedViewArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  const view = yield* store.createView(projectId, actorId, payload)
  return view
}, handleFailure)

export const updateSavedView = Effect.fn("issues.updateView")(function* ({
  params,
  payload,
}: UpdateSavedViewArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  const view = yield* store.updateView(projectId, actorId, params.viewId, payload)
  return view
}, handleFailure)

export const deleteSavedView = Effect.fn("issues.deleteView")(function* ({
  params,
}: DeleteSavedViewArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  const result = yield* store.deleteView(projectId, actorId, params.viewId)
  return { deleted: result.deleted }
}, handleFailure)

export const setIssuePriority = Effect.fn("issues.setPriority")(function* ({
  params,
  payload,
}: SetIssuePriorityArgs) {
  yield* requireScope("event:write")
  const store = yield* IssueStore
  const actorId = yield* CurrentActor
  return yield* store
    .setPriority(yield* CurrentProject, params.issueId, payload.priority, actorId)
    .pipe(storeTransaction)
}, handleFailure)

export const setIssueAssignee = Effect.fn("issues.setAssignee")(function* ({
  params,
  payload,
}: SetIssueAssigneeArgs) {
  yield* requireScope("event:write")
  const store = yield* IssueStore
  const actorId = yield* CurrentActor
  return yield* store
    .setAssignee(
      yield* CurrentProject,
      params.issueId,
      Option.fromNullOr(payload.assigneeId),
      actorId,
    )
    .pipe(storeTransaction)
}, handleFailure)

export const setIssuesStatus = Effect.fn("issues.setStatuses")(function* ({
  payload,
}: SetIssuesStatusArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  const ids = [...new Set(payload.issueIds)]
  yield* Effect.forEach(
    ids,
    (issueId) => store.setStatus(projectId, issueId, payload.status, actorId),
    { concurrency: 1, discard: true },
  ).pipe(storeTransaction)
  return { updated: ids.length }
}, handleFailure)

export const setIssuesPriority = Effect.fn("issues.setPriorities")(function* ({
  payload,
}: SetIssuesPriorityArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const ids = [...new Set(payload.issueIds)]
  const actorId = yield* CurrentActor
  yield* Effect.forEach(
    ids,
    (issueId) => store.setPriority(projectId, issueId, payload.priority, actorId),
    { concurrency: 1, discard: true },
  ).pipe(storeTransaction)
  return { updated: ids.length }
}, handleFailure)

export const selectIssueEvent = Effect.fn("issues.selectEvent")(function* ({
  params,
  query,
}: SelectIssueEventArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const selection = yield* store.selectIssueEvent(yield* CurrentProject, params.issueId, {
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
}, handleFailure)

export const listIssueActivity = Effect.fn("issues.activity")(function* ({
  params,
  query,
}: ListIssueActivityArgs) {
  yield* requireScope("event:read")
  const store = yield* IssueStore
  const pageSize = yield* PageSize
  const page = yield* store.listStatusActivity(
    yield* CurrentProject,
    params.issueId,
    query.limit ?? pageSize,
    Option.fromUndefinedOr(query.cursor),
  )
  return { activities: page.items, nextCursor: page.nextCursor }
}, handleFailure)

export const getIssue = Effect.fn("issues.get")(function* ({ params, query }: GetIssueArgs) {
  yield* requireScope("event:read")
  const store = yield* IssueStore
  const issue = yield* store.get(yield* CurrentProject, params.issueId, {
    environment: Option.fromUndefinedOr(query.environment),
    release: Option.fromUndefinedOr(query.release),
    start: Option.fromUndefinedOr(query.start),
    end: Option.fromUndefinedOr(query.end),
    trend: Option.fromUndefinedOr(query.trend),
  })
  return issue
}, handleFailure)

export const setIssueStatus = Effect.fn("issues.setStatus")(function* ({
  params,
  payload,
}: SetIssueStatusArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const actorId = yield* CurrentActor
  return yield* store
    .setStatus(projectId, params.issueId, payload.status, actorId)
    .pipe(storeTransaction)
}, handleFailure)

export const deleteIssue = Effect.fn("issues.delete")(function* ({ params }: DeleteIssueArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const actorId = yield* CurrentActor
  const deleted = yield* store.delete(projectId, params.issueId, actorId).pipe(storeTransaction)
  return { deleted }
}, handleFailure)
