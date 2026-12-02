import * as PostgresDrizzle from "drizzle-orm/postgres/effect";
import { Effect, Layer, type Redacted } from "effect";
import {
  IssueStore,
  type IssueStatus,
  type ListOptions,
  type RecordInput,
} from "../issue-store.ts";
import { listIssues, recordIssue, setIssueStatus } from "./queries.ts";

export const postgres = (options: {
  readonly url: Redacted.Redacted<string>;
}): Layer.Layer<IssueStore> =>
  Layer.effect(
    IssueStore,
    Effect.gen(function* () {
      const db = yield* PostgresDrizzle.makeWithDefaults();

      const record = Effect.fn("IssueStore.record")((input: RecordInput) => recordIssue(db, input));
      const list = Effect.fn("IssueStore.list")((projectId: string, options: ListOptions) =>
        listIssues(db, projectId, options),
      );
      const setStatus = Effect.fn("IssueStore.setStatus")(
        (projectId: string, issueId: string, status: IssueStatus) =>
          setIssueStatus(db, projectId, issueId, status),
      );

      return IssueStore.of({ record, list, setStatus });
    }).pipe(Effect.orDie),
  ).pipe(
    Layer.provide(Layer.orDie(PostgresDrizzle.DrizzlePostgresClient.layer({ url: options.url }))),
  );
