import { asProblems, toProblem } from "@watchpost/api"
import { CurrentActor, CurrentProject } from "@watchpost/api"
import type {
  CreateSavedViewArgs,
  DeleteSavedViewArgs,
  GetIssueArgs,
  ListIssuesArgs,
  SetIssueAssigneeArgs,
  SetIssuePriorityArgs,
  SetIssueStatusArgs,
  TagValuesArgs,
  UpdateSavedViewArgs,
} from "@watchpost/api"
import { IssueStore } from "@watchpost/issues"
import { Database } from "@watchpost/postgres"
import { Effect } from "effect"
import { PageSize } from "../pagination.ts"
import { requireScope } from "../scopes.ts"

export const listIssues = Effect.fn("api.listIssues")(function* ({ query }: ListIssuesArgs) {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const pageSize = yield* PageSize
  const issues = yield* store
    .list(projectId, {
      status: query.status,
      search: query.search,
      level: query.level,
      environments: [
        ...(query.environments ?? []),
        ...(query.environment ? [query.environment] : []),
      ],
      sort: query.sort,
      trend: query.trend,
      start: query.start,
      end: query.end,
      cursor: query.cursor,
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
    .tagValues(projectId, query.key, query.search, query.limit ?? 20)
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
      store.setAssignee(yield* CurrentProject, params.issueId, payload.assigneeId).pipe(asProblems),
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
