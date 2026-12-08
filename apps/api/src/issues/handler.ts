import {
  CurrentActor,
  CurrentProject,
  asProblems,
  toProblem,
  type CreateSavedViewArgs,
  type DeleteSavedViewArgs,
  type GetIssueArgs,
  type ListIssuesArgs,
  type SetIssueAssigneeArgs,
  type SetIssuePriorityArgs,
  type SetIssueStatusArgs,
  type TagValuesArgs,
  type UpdateSavedViewArgs,
} from "@watchpost/api"
import { IssueStore } from "@watchpost/issues"
import { Database } from "@watchpost/postgres"
import { Effect, Option } from "effect"
import { PageSize } from "../pagination.ts"
import { requireScope } from "../scopes.ts"

export const listIssues = Effect.fn("api.listIssues")(function* ({ query }: ListIssuesArgs) {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const pageSize = yield* PageSize
  const issues = yield* store
    .list(projectId, {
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
    .pipe(asProblems)
  return { issues: issues.items, nextCursor: issues.nextCursor }
})

export const getIssueTagValues = Effect.fn("api.getIssueTagValues")(function* ({
  query,
}: TagValuesArgs) {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const result = yield* store
    .tagValues(projectId, query.key, Option.fromUndefinedOr(query.search), query.limit ?? 20)
    .pipe(asProblems)
  return result
})

export const listSavedViews = Effect.fn("api.listSavedViews")(function* () {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  const views = yield* store.listViews(projectId, actorId).pipe(asProblems)
  return { views }
})

export const createSavedView = Effect.fn("api.createSavedView")(function* ({
  payload,
}: CreateSavedViewArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  return yield* store.createView(projectId, actorId, payload).pipe(asProblems)
})

export const updateSavedView = Effect.fn("api.updateSavedView")(function* ({
  params,
  payload,
}: UpdateSavedViewArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  return yield* store.updateView(projectId, actorId, params.viewId, payload).pipe(asProblems)
})

export const deleteSavedView = Effect.fn("api.deleteSavedView")(function* ({
  params,
}: DeleteSavedViewArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  return yield* store.deleteView(projectId, actorId, params.viewId).pipe(asProblems)
})

export const setIssuePriority = Effect.fn("api.setIssuePriority")(function* ({
  params,
  payload,
}: SetIssuePriorityArgs) {
  yield* requireScope("event:write")
  const store = yield* IssueStore
  const database = yield* Database
  return yield* database
    .transaction(
      store.setPriority(yield* CurrentProject, params.issueId, payload.priority).pipe(asProblems),
    )
    .pipe(
      Effect.catchTag("SqlError", (error) =>
        Effect.fail(toProblem({ code: "SqlError", context: { reason: error.reason._tag } })),
      ),
    )
})

export const setIssueAssignee = Effect.fn("api.setIssueAssignee")(function* ({
  params,
  payload,
}: SetIssueAssigneeArgs) {
  yield* requireScope("event:write")
  const store = yield* IssueStore
  const database = yield* Database
  return yield* database
    .transaction(
      store
        .setAssignee(yield* CurrentProject, params.issueId, Option.fromNullOr(payload.assigneeId))
        .pipe(asProblems),
    )
    .pipe(
      Effect.catchTag("SqlError", (error) =>
        Effect.fail(toProblem({ code: "SqlError", context: { reason: error.reason._tag } })),
      ),
    )
})

export const getIssue = Effect.fn("api.getIssue")(function* ({ params }: GetIssueArgs) {
  yield* requireScope("event:read")
  const store = yield* IssueStore
  return yield* store.get(yield* CurrentProject, params.issueId).pipe(asProblems)
})

export const setIssueStatus = Effect.fn("api.setIssueStatus")(function* ({
  params,
  payload,
}: SetIssueStatusArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const database = yield* Database
  const actorId = yield* CurrentActor
  return yield* database
    .transaction(
      store.setStatus(projectId, params.issueId, payload.status, actorId).pipe(asProblems),
    )
    .pipe(
      Effect.catchTag("SqlError", (error) =>
        Effect.fail(toProblem({ code: "SqlError", context: { reason: error.reason._tag } })),
      ),
    )
})
