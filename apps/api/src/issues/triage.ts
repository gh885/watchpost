import { CurrentProject, api, type SetIssueStatusArgs } from "@watchpost/contract"
import { InvalidError } from "@watchpost/failure"
import { MembershipStore } from "@watchpost/identity/service"
import { IssueStore, type IssueIgnoreInput } from "@watchpost/issues/service"
import { ProjectStore } from "@watchpost/projects/service"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { batchIssues, mutateIssue } from "./access.ts"

type IgnoreFields = Pick<
  SetIssueStatusArgs["payload"],
  "ignoreDuration" | "ignoreCount" | "ignoreWindow" | "ignoreUserCount" | "ignoreUserWindow"
>

const ignoreInput = (payload: IgnoreFields): Option.Option<IssueIgnoreInput> =>
  payload.ignoreDuration === undefined &&
  payload.ignoreCount === undefined &&
  payload.ignoreWindow === undefined &&
  payload.ignoreUserCount === undefined &&
  payload.ignoreUserWindow === undefined
    ? Option.none()
    : Option.some({
        duration: Option.fromUndefinedOr(payload.ignoreDuration),
        count: Option.fromUndefinedOr(payload.ignoreCount),
        window: Option.fromUndefinedOr(payload.ignoreWindow),
        userCount: Option.fromUndefinedOr(payload.ignoreUserCount),
        userWindow: Option.fromUndefinedOr(payload.ignoreUserWindow),
      })

export const setIssuePriority = HttpApiBuilder.handler(
  api,
  "issues",
  "setIssuePriority",
  Effect.fn("issues.setPriority")(function* ({ params, payload }) {
    const store = yield* IssueStore
    return yield* mutateIssue(
      params.issueId,
      { priority: payload.priority },
      (projectId, issueId, actorId) =>
        store.setPriority(projectId, issueId, payload.priority, actorId),
    )
  }),
)

export const setIssueAssignee = HttpApiBuilder.handler(
  api,
  "issues",
  "setIssueAssignee",
  Effect.fn("issues.setAssignee")(function* ({ params, payload }) {
    const store = yield* IssueStore
    const projectId = yield* CurrentProject
    if (Option.isSome(payload.assigneeId)) {
      const project = yield* (yield* ProjectStore).get(projectId)
      const role = yield* (yield* MembershipStore).role(
        project.organizationId,
        payload.assigneeId.value,
      )
      if (Option.isNone(role)) {
        return yield* new InvalidError({ detail: "指派用户不属于该项目所属组织" })
      }
    }
    return yield* mutateIssue(params.issueId, {}, (resolvedProjectId, issueId, actorId) =>
      store.setAssignee(resolvedProjectId, issueId, payload.assigneeId, actorId),
    )
  }),
)

export const setIssuesStatus = HttpApiBuilder.handler(
  api,
  "issues",
  "setIssuesStatus",
  Effect.fn("issues.setStatuses")(function* ({ payload }) {
    const store = yield* IssueStore
    const ignore = ignoreInput(payload)
    return yield* batchIssues(
      payload.issueIds,
      { status: payload.status },
      (projectId, issueId, actorId) =>
        store.setStatus(projectId, issueId, payload.status, actorId, Option.none(), ignore),
    )
  }),
)

export const setIssuesPriority = HttpApiBuilder.handler(
  api,
  "issues",
  "setIssuesPriority",
  Effect.fn("issues.setPriorities")(function* ({ payload }) {
    const store = yield* IssueStore
    return yield* batchIssues(
      payload.issueIds,
      { priority: payload.priority },
      (projectId, issueId, actorId) =>
        store.setPriority(projectId, issueId, payload.priority, actorId),
    )
  }),
)

export const setIssueStatus = HttpApiBuilder.handler(
  api,
  "issues",
  "setIssueStatus",
  Effect.fn("issues.setStatus")(function* ({ params, payload }) {
    const store = yield* IssueStore
    const resolution =
      payload.resolvedInNextRelease === true
        ? Option.some({ type: "in_next_release" as const, anchorAt: yield* nowEpochSeconds })
        : Option.none()
    const ignore = ignoreInput(payload)
    return yield* mutateIssue(
      params.issueId,
      { status: payload.status },
      (projectId, issueId, actorId) =>
        store.setStatus(projectId, issueId, payload.status, actorId, resolution, ignore),
    )
  }),
)

export const deleteIssue = HttpApiBuilder.handler(
  api,
  "issues",
  "deleteIssue",
  Effect.fn("issues.delete")(function* ({ params }) {
    const store = yield* IssueStore
    return {
      deleted: yield* mutateIssue(params.issueId, {}, (projectId, issueId, actorId) =>
        store.delete(projectId, issueId, actorId),
      ),
    }
  }),
)
