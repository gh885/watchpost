import { IssueStore } from "@watchpost/issues";
import { Effect } from "effect";
import {
  IssueNotFound,
  IssueStoreUnavailable,
  issuesLimit,
  type ListIssuesArgs,
  type SetIssueStatusArgs,
} from "./api.ts";

const toUnavailable = (code: "Unavailable" | "Corrupt" = "Unavailable") =>
  new IssueStoreUnavailable({
    detail: code === "Corrupt" ? "存储的 Issue 无法解码" : "Issue 存储不可用",
  });

export const listIssues = Effect.fn("api.listIssues")(function* ({
  params,
  query,
}: ListIssuesArgs) {
  const store = yield* IssueStore;
  const issues = yield* store
    .list(params.projectId, {
      status: query.status,
      limit: query.limit ?? issuesLimit.default,
    })
    .pipe(
      Effect.mapError((error) =>
        toUnavailable(error.code === "Corrupt" ? "Corrupt" : "Unavailable"),
      ),
    );

  return { issues };
});

export const setIssueStatus = Effect.fn("api.setIssueStatus")(function* ({
  params,
  payload,
}: SetIssueStatusArgs) {
  const store = yield* IssueStore;
  const issue = yield* store
    .setStatus(params.projectId, params.issueId, payload.status)
    .pipe(
      Effect.mapError((error) =>
        error.code === "NotFound" ? new IssueNotFound({ detail: "Issue 不存在" }) : toUnavailable(),
      ),
    );

  return issue;
});
