import { asProblems, toProblem } from "@watchpost/api"
import { CurrentActor, CurrentProject } from "@watchpost/api"
import type { GetIssueArgs, ListIssuesArgs, SetIssueStatusArgs } from "@watchpost/api"
import { IssueStore } from "@watchpost/issues"
import { Database } from "@watchpost/postgres"
import { Effect } from "effect"
import { PageSize } from "../pagination.ts"

export const listIssues = Effect.fn("api.listIssues")(function* ({ query }: ListIssuesArgs) {
  const projectId = yield* CurrentProject
  const store = yield* IssueStore
  const pageSize = yield* PageSize
  const issues = yield* store
    .list(projectId, {
      status: query.status,
      cursor: query.cursor,
      limit: query.limit ?? pageSize,
    })
    .pipe(asProblems)
  return { issues: issues.items, nextCursor: issues.nextCursor }
})

export const getIssue = Effect.fn("api.getIssue")(function* ({ params }: GetIssueArgs) {
  const store = yield* IssueStore
  return yield* store.get(yield* CurrentProject, params.issueId).pipe(asProblems)
})

export const setIssueStatus = Effect.fn("api.setIssueStatus")(function* ({
  params,
  payload,
}: SetIssueStatusArgs) {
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
