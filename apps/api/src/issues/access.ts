import { CurrentActor, CurrentProject, type IssueId, type ProjectId } from "@watchpost/contract"
import { IssueStore, type IssueError } from "@watchpost/issues/service"
import { Database, type Db, type TxDb } from "@watchpost/postgres"
import { Effect } from "effect"

export const resolveReadableIssue = Effect.fnUntraced(function* (rawIssueId: IssueId) {
  const store = yield* IssueStore
  const projectId = yield* CurrentProject
  const issueId = yield* store.resolveId(projectId, rawIssueId)
  yield* Effect.annotateCurrentSpan({ issueId })
  return { projectId, issueId }
})

export const mutateIssue = Effect.fnUntraced(function* <A>(
  rawIssueId: IssueId,
  extraSpan: Record<string, unknown>,
  action: (
    projectId: ProjectId,
    issueId: IssueId,
    actorId: string,
  ) => Effect.Effect<A, IssueError, TxDb | Db>,
) {
  const store = yield* IssueStore
  const database = yield* Database
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  return yield* database.transaction(
    Effect.gen(function* () {
      const issueId = yield* store.resolveId(projectId, rawIssueId)
      yield* Effect.annotateCurrentSpan({ issueId, ...extraSpan })
      return yield* action(projectId, issueId, actorId)
    }),
  )
})

export const batchIssues = Effect.fnUntraced(function* (
  issueIds: readonly IssueId[],
  spanAttrs: Record<string, unknown>,
  action: (
    projectId: ProjectId,
    issueId: IssueId,
    actorId: string,
  ) => Effect.Effect<unknown, IssueError, TxDb | Db>,
) {
  const database = yield* Database
  const projectId = yield* CurrentProject
  const actorId = yield* CurrentActor
  const ids = [...new Set(issueIds)]
  yield* Effect.annotateCurrentSpan({ issueIds: ids.length, ...spanAttrs })
  yield* database.transaction(
    Effect.forEach(ids, (issueId) => action(projectId, issueId, actorId), {
      concurrency: 1,
      discard: true,
    }),
  )
  return { updated: ids.length }
})
