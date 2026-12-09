import {
  CurrentActor,
  CurrentProject,
  asProblems,
  toProblem,
  type CreateSavedViewArgs,
  type IssueSchema,
  type SavedIssueViewSchema,
  type DeleteSavedViewArgs,
  type GetIssueArgs,
  type ListIssuesArgs,
  type ListIssueActivityArgs,
  type SelectIssueEventArgs,
  type SetIssueAssigneeArgs,
  type SetIssuePriorityArgs,
  type SetIssueStatusArgs,
  type TagValuesArgs,
  type UpdateSavedViewArgs,
} from "@watchpost/contract"
import { EventStore } from "@watchpost/eventstore"
import { IssueStore, type Issue, type SavedIssueView } from "@watchpost/issues"
import { Database } from "@watchpost/postgres"
import { Effect, Option } from "effect"
import { PageSize } from "../pagination.ts"
import { requireScope } from "../scopes.ts"

const toIssue = (issue: Issue): typeof IssueSchema.Type => ({
  id: issue.id,
  project_id: issue.project_id,
  type: issue.type,
  title: issue.title,
  location: issue.location,
  level: issue.level,
  status: issue.status,
  priority: issue.priority,
  assignee_id: issue.assignee_id,
  count: issue.count,
  user_count: issue.user_count,
  period_count: issue.period_count,
  period_user_count: issue.period_user_count,
  trend: issue.trend,
  trend_start: issue.trend_start,
  trend_interval: issue.trend_interval,
  first_seen: issue.first_seen,
  last_seen: issue.last_seen,
})

const toSavedView = (view: SavedIssueView): typeof SavedIssueViewSchema.Type => ({
  id: view.id,
  project_id: view.project_id,
  owner_id: view.owner_id,
  name: view.name,
  query: view.query,
  sort: view.sort,
  range: view.range,
  environment: view.environment,
  status: view.status,
  view: view.view,
  trend: view.trend,
  start: view.start,
  end: view.end,
})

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
  return { issues: issues.items.map(toIssue), nextCursor: issues.nextCursor }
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
  return { values: result.values }
})

export const listSavedViews = Effect.fn("api.listSavedViews")(function* () {
  yield* requireScope("event:read")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  const views = yield* store.listViews(projectId, actorId).pipe(asProblems)
  return { views: views.map(toSavedView) }
})

export const createSavedView = Effect.fn("api.createSavedView")(function* ({
  payload,
}: CreateSavedViewArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  const view = yield* store.createView(projectId, actorId, payload).pipe(asProblems)
  return toSavedView(view)
})

export const updateSavedView = Effect.fn("api.updateSavedView")(function* ({
  params,
  payload,
}: UpdateSavedViewArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  const view = yield* store.updateView(projectId, actorId, params.viewId, payload).pipe(asProblems)
  return toSavedView(view)
})

export const deleteSavedView = Effect.fn("api.deleteSavedView")(function* ({
  params,
}: DeleteSavedViewArgs) {
  yield* requireScope("event:write")
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const store = yield* IssueStore
  const result = yield* store.deleteView(projectId, actorId, params.viewId).pipe(asProblems)
  return { deleted: result.deleted }
})

export const setIssuePriority = Effect.fn("api.setIssuePriority")(function* ({
  params,
  payload,
}: SetIssuePriorityArgs) {
  yield* requireScope("event:write")
  const store = yield* IssueStore
  const database = yield* Database
  const issue = yield* database
    .transaction(
      store.setPriority(yield* CurrentProject, params.issueId, payload.priority).pipe(asProblems),
    )
    .pipe(
      Effect.catchTag("SqlError", (error) =>
        Effect.fail(toProblem({ code: "SqlError", context: { reason: error.reason._tag } })),
      ),
    )
  return toIssue(issue)
})

export const setIssueAssignee = Effect.fn("api.setIssueAssignee")(function* ({
  params,
  payload,
}: SetIssueAssigneeArgs) {
  yield* requireScope("event:write")
  const store = yield* IssueStore
  const database = yield* Database
  const issue = yield* database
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
  return toIssue(issue)
})

export const selectIssueEvent = Effect.fn("api.selectIssueEvent")(function* ({
  params,
  query,
}: SelectIssueEventArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const selection = yield* store
    .selectIssueEvent(yield* CurrentProject, params.issueId, {
      eventId: Option.fromUndefinedOr(query.eventId),
      environment: Option.fromUndefinedOr(query.environment),
      release: Option.fromUndefinedOr(query.release),
      start: Option.fromUndefinedOr(query.start),
      end: Option.fromUndefinedOr(query.end),
    })
    .pipe(asProblems)
  return {
    first: selection.first,
    latest: selection.latest,
    selected: selection.selected,
    previous: selection.previous,
    next: selection.next,
  }
})

export const listIssueActivity = Effect.fn("api.listIssueActivity")(function* ({
  params,
  query,
}: ListIssueActivityArgs) {
  yield* requireScope("event:read")
  const store = yield* IssueStore
  const pageSize = yield* PageSize
  const page = yield* store
    .listStatusActivity(
      yield* CurrentProject,
      params.issueId,
      query.limit ?? pageSize,
      Option.fromUndefinedOr(query.cursor),
    )
    .pipe(asProblems)
  return { activities: page.items, nextCursor: page.nextCursor }
})

export const getIssue = Effect.fn("api.getIssue")(function* ({ params, query }: GetIssueArgs) {
  yield* requireScope("event:read")
  const store = yield* IssueStore
  const issue = yield* store
    .get(yield* CurrentProject, params.issueId, {
      environment: Option.fromUndefinedOr(query.environment),
      release: Option.fromUndefinedOr(query.release),
      start: Option.fromUndefinedOr(query.start),
      end: Option.fromUndefinedOr(query.end),
      trend: Option.fromUndefinedOr(query.trend),
    })
    .pipe(asProblems)
  return toIssue(issue)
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
  const issue = yield* database
    .transaction(
      store.setStatus(projectId, params.issueId, payload.status, actorId).pipe(asProblems),
    )
    .pipe(
      Effect.catchTag("SqlError", (error) =>
        Effect.fail(toProblem({ code: "SqlError", context: { reason: error.reason._tag } })),
      ),
    )
  return toIssue(issue)
})
