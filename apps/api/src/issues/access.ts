import { CurrentActor, type IssueId, type ProjectId } from "@watchpost/contract"
import type { IssueError, IssueStore } from "@watchpost/issues/service"
import type { Database, Db, TxDb } from "@watchpost/postgres"
import { Effect } from "effect"

import { requireProject } from "../auth/scopes.ts"

export interface IssueAccessDeps {
  readonly store: IssueStore["Service"]
  readonly database: Database["Service"]
}

export const makeIssueAccess = ({ store, database }: IssueAccessDeps) => {
  const tx = <A>(effect: Effect.Effect<A, IssueError, TxDb | Db>) => database.transaction(effect)

  const resolveReadableIssue = Effect.fnUntraced(function* (
    rawIssueId: IssueId,
    extraSpan?: Record<string, unknown>,
  ) {
    const projectId = yield* requireProject("event:read")
    const issueId = yield* store.resolveId(projectId, rawIssueId)
    yield* Effect.annotateCurrentSpan(
      extraSpan === undefined ? { issueId } : { issueId, ...extraSpan },
    )
    return { projectId, issueId }
  })

  const mutateIssue = Effect.fnUntraced(function* <A>(
    rawIssueId: IssueId,
    extraSpan: Record<string, unknown>,
    action: (
      projectId: ProjectId,
      issueId: IssueId,
      actorId: string,
    ) => Effect.Effect<A, IssueError, TxDb | Db>,
  ) {
    const projectId = yield* requireProject("event:write")
    const actorId = yield* CurrentActor
    return yield* tx(
      Effect.gen(function* () {
        const issueId = yield* store.resolveId(projectId, rawIssueId)
        yield* Effect.annotateCurrentSpan({ issueId, ...extraSpan })
        return yield* action(projectId, issueId, actorId)
      }),
    )
  })

  const batchIssues = Effect.fnUntraced(function* (
    issueIds: readonly IssueId[],
    spanAttrs: Record<string, unknown>,
    action: (
      projectId: ProjectId,
      issueId: IssueId,
      actorId: string,
    ) => Effect.Effect<unknown, IssueError, TxDb | Db>,
  ) {
    const projectId = yield* requireProject("event:write")
    const actorId = yield* CurrentActor
    const ids = [...new Set(issueIds)]
    yield* Effect.annotateCurrentSpan({ issueIds: ids.length, ...spanAttrs })
    yield* tx(
      Effect.forEach(ids, (issueId) => action(projectId, issueId, actorId), {
        concurrency: 1,
        discard: true,
      }),
    )
    return { updated: ids.length }
  })

  return { tx, resolveReadableIssue, mutateIssue, batchIssues }
}

export type IssueAccess = ReturnType<typeof makeIssueAccess>
