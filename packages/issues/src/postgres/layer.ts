import { Db } from "@watchpost/postgres"
import { Effect, Layer } from "effect"
import { IssueStore } from "../issue-store.ts"
import { getIssue, listIssues, recordIssue, setIssueStatus } from "./queries.ts"

export const postgres = Layer.succeed(
  IssueStore,
  IssueStore.of({
    record: Effect.fn("IssueStore.record")(function* (input) {
      return yield* recordIssue(yield* Db, input)
    }),
    list: Effect.fn("IssueStore.list")(function* (projectId, options) {
      return yield* listIssues(yield* Db, projectId, options)
    }),
    get: Effect.fn("IssueStore.get")(function* (projectId, issueId) {
      return yield* getIssue(yield* Db, projectId, issueId)
    }),
    setStatus: Effect.fn("IssueStore.setStatus")(function* (projectId, issueId, status, actorId) {
      return yield* setIssueStatus(yield* Db, projectId, issueId, status, actorId)
    }),
  }),
)
