import { Db } from "@watchpost/postgres";
import { Effect, Layer } from "effect";
import {
  IssueStore,
  type IssueStatus,
  type ListOptions,
  type RecordInput,
} from "../issue-store.ts";
import { listIssues, recordIssue, setIssueStatus } from "./queries.ts";

export const postgres: Layer.Layer<IssueStore> = Layer.effect(
  IssueStore,
  Effect.succeed(
    IssueStore.of({
      record: Effect.fn("IssueStore.record")(function* (input: RecordInput) {
        const db = yield* Db;
        return yield* recordIssue(db, input);
      }),
      list: Effect.fn("IssueStore.list")(function* (projectId: string, options: ListOptions) {
        const db = yield* Db;
        return yield* listIssues(db, projectId, options);
      }),
      setStatus: Effect.fn("IssueStore.setStatus")(function* (
        projectId: string,
        issueId: string,
        status: IssueStatus,
      ) {
        const db = yield* Db;
        return yield* setIssueStatus(db, projectId, issueId, status);
      }),
    }),
  ),
);
