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
import { UnavailableError } from "@watchpost/model"
import { Database, type Db } from "@watchpost/postgres"
import { Effect, Option } from "effect"
import { PageSize } from "../pagination.ts"
import { requireScope } from "../scopes.ts"
import { handed } from "../handlers.ts"

const storeTransaction = <A>(effect: Effect.Effect<A, IssueError, Db>) =>
  Effect.flatMap(Database, (database) =>
    database
      .transaction(effect)
      .pipe(
        Effect.catchTag("SqlError", (error) => new UnavailableError({ reason: error.reason._tag })),
      ),
  )

export const listIssues = handed(
  Effect.fn("api.listIssues")(function* ({ query }: ListIssuesArgs) {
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
  }),
)

export const getIssueTagValues = handed(
  Effect.fn("api.getIssueTagValues")(function* ({ query }: TagValuesArgs) {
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
  }),
)

const TAG_SORTS = ["count", "last_seen", "value"] as const

const parseTagSort = (value: string | undefined): IssueTagSort => {
  const raw = value ?? ""
  const descending = raw.startsWith("-")
  const field = descending ? raw.slice(1) : raw
  const match = TAG_SORTS.find((sort) => sort === field)
  if (match === undefined) return "-count"
  return `${descending ? "-" : ""}${match}` as IssueTagSort
}

export const listIssueTags = handed(
  Effect.fn("api.listIssueTags")(function* ({ params, query }: IssueTagsArgs) {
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
  }),
)

export const listSavedViews = handed(
  Effect.fn("api.listSavedViews")(function* () {
    yield* requireScope("event:read")
    const projectId = yield* CurrentProject
    const actorId = yield* CurrentActor
    const store = yield* IssueStore
    const views = yield* store.listViews(projectId, actorId)
    return { views }
  }),
)

export const createSavedView = handed(
  Effect.fn("api.createSavedView")(function* ({ payload }: CreateSavedViewArgs) {
    yield* requireScope("event:write")
    const projectId = yield* CurrentProject
    const actorId = yield* CurrentActor
    const store = yield* IssueStore
    const view = yield* store.createView(projectId, actorId, payload)
    return view
  }),
)

export const updateSavedView = handed(
  Effect.fn("api.updateSavedView")(function* ({ params, payload }: UpdateSavedViewArgs) {
    yield* requireScope("event:write")
    const projectId = yield* CurrentProject
    const actorId = yield* CurrentActor
    const store = yield* IssueStore
    const view = yield* store.updateView(projectId, actorId, params.viewId, payload)
    return view
  }),
)

export const deleteSavedView = handed(
  Effect.fn("api.deleteSavedView")(function* ({ params }: DeleteSavedViewArgs) {
    yield* requireScope("event:write")
    const projectId = yield* CurrentProject
    const actorId = yield* CurrentActor
    const store = yield* IssueStore
    const result = yield* store.deleteView(projectId, actorId, params.viewId)
    return { deleted: result.deleted }
  }),
)

export const setIssuePriority = handed(
  Effect.fn("api.setIssuePriority")(function* ({ params, payload }: SetIssuePriorityArgs) {
    yield* requireScope("event:write")
    const store = yield* IssueStore
    const actorId = yield* CurrentActor
    return yield* store
      .setPriority(yield* CurrentProject, params.issueId, payload.priority, actorId)
      .pipe(storeTransaction)
  }),
)

export const setIssueAssignee = handed(
  Effect.fn("api.setIssueAssignee")(function* ({ params, payload }: SetIssueAssigneeArgs) {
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
  }),
)

export const setIssuesStatus = handed(
  Effect.fn("api.setIssuesStatus")(function* ({ payload }: SetIssuesStatusArgs) {
    yield* requireScope("event:write")
    const projectId = yield* CurrentProject
    const actorId = yield* CurrentActor
    const store = yield* IssueStore
    const ids = [...new Set(payload.issueIds)]
    yield* Effect.forEach(
      ids,
      (issueId) => store.setStatus(projectId, issueId, payload.status, actorId),
      { concurrency: 1 },
    ).pipe(storeTransaction)
    return { updated: ids.length }
  }),
)

export const setIssuesPriority = handed(
  Effect.fn("api.setIssuesPriority")(function* ({ payload }: SetIssuesPriorityArgs) {
    yield* requireScope("event:write")
    const projectId = yield* CurrentProject
    const store = yield* IssueStore
    const ids = [...new Set(payload.issueIds)]
    const actorId = yield* CurrentActor
    yield* Effect.forEach(
      ids,
      (issueId) => store.setPriority(projectId, issueId, payload.priority, actorId),
      {
        concurrency: 1,
      },
    ).pipe(storeTransaction)
    return { updated: ids.length }
  }),
)

export const selectIssueEvent = handed(
  Effect.fn("api.selectIssueEvent")(function* ({ params, query }: SelectIssueEventArgs) {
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
  }),
)

export const listIssueActivity = handed(
  Effect.fn("api.listIssueActivity")(function* ({ params, query }: ListIssueActivityArgs) {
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
  }),
)

export const getIssue = handed(
  Effect.fn("api.getIssue")(function* ({ params, query }: GetIssueArgs) {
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
  }),
)

export const setIssueStatus = handed(
  Effect.fn("api.setIssueStatus")(function* ({ params, payload }: SetIssueStatusArgs) {
    yield* requireScope("event:write")
    const projectId = yield* CurrentProject
    const store = yield* IssueStore
    const actorId = yield* CurrentActor
    return yield* store
      .setStatus(projectId, params.issueId, payload.status, actorId)
      .pipe(storeTransaction)
  }),
)

export const deleteIssue = handed(
  Effect.fn("api.deleteIssue")(function* ({ params }: DeleteIssueArgs) {
    yield* requireScope("event:write")
    const projectId = yield* CurrentProject
    const store = yield* IssueStore
    const actorId = yield* CurrentActor
    const deleted = yield* store.delete(projectId, params.issueId, actorId).pipe(storeTransaction)
    return { deleted }
  }),
)
