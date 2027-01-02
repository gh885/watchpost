import { api, type SetIssueStatusArgs } from "@watchpost/contract"
import { InvalidError } from "@watchpost/failure"
import { MembershipStore } from "@watchpost/identity/db"
import { IssueStore, type IssueIgnoreInput } from "@watchpost/issues/db"
import { ProjectStore } from "@watchpost/projects/db"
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
  Effect.fn("issues.setPriority")(function* ({ params: { projectId, issueId }, payload }) {
    const store = yield* IssueStore
    return yield* mutateIssue(
      projectId,
      issueId,
      { priority: payload.priority },
      (resolvedProjectId, resolvedIssueId, actorId) =>
        store.setPriority(resolvedProjectId, resolvedIssueId, payload.priority, actorId),
    )
  }),
)

export const setIssueAssignee = HttpApiBuilder.handler(
  api,
  "issues",
  "setIssueAssignee",
  Effect.fn("issues.setAssignee")(function* ({ params: { projectId, issueId }, payload }) {
    const store = yield* IssueStore
    if (Option.isSome(payload.assigneeId)) {
      const projects = yield* ProjectStore
      const project = yield* projects.get(projectId)
      const memberships = yield* MembershipStore
      const role = yield* memberships.role(project.organizationId, payload.assigneeId.value)
      if (Option.isNone(role)) {
        return yield* new InvalidError({ detail: "指派用户不属于该项目所属组织" })
      }
    }
    return yield* mutateIssue(
      projectId,
      issueId,
      {},
      (resolvedProjectId, resolvedIssueId, actorId) =>
        store.setAssignee(resolvedProjectId, resolvedIssueId, payload.assigneeId, actorId),
    )
  }),
)

export const setIssuesStatus = HttpApiBuilder.handler(
  api,
  "issues",
  "setIssuesStatus",
  Effect.fn("issues.setStatuses")(function* ({ params: { projectId }, payload }) {
    const store = yield* IssueStore
    const ignore = ignoreInput(payload)
    return yield* batchIssues(
      projectId,
      payload.issueIds,
      { status: payload.status },
      (resolvedProjectId, resolvedIssueId, actorId) =>
        store.setStatus(
          resolvedProjectId,
          resolvedIssueId,
          payload.status,
          actorId,
          Option.none(),
          ignore,
        ),
    )
  }),
)

export const setIssuesPriority = HttpApiBuilder.handler(
  api,
  "issues",
  "setIssuesPriority",
  Effect.fn("issues.setPriorities")(function* ({ params: { projectId }, payload }) {
    const store = yield* IssueStore
    return yield* batchIssues(
      projectId,
      payload.issueIds,
      { priority: payload.priority },
      (resolvedProjectId, resolvedIssueId, actorId) =>
        store.setPriority(resolvedProjectId, resolvedIssueId, payload.priority, actorId),
    )
  }),
)

export const setIssueStatus = HttpApiBuilder.handler(
  api,
  "issues",
  "setIssueStatus",
  Effect.fn("issues.setStatus")(function* ({ params: { projectId, issueId }, payload }) {
    const store = yield* IssueStore
    const resolution =
      payload.resolvedInNextRelease === true
        ? Option.some({ type: "in_next_release" as const, anchorAt: yield* nowEpochSeconds })
        : Option.none()
    const ignore = ignoreInput(payload)
    return yield* mutateIssue(
      projectId,
      issueId,
      { status: payload.status },
      (resolvedProjectId, resolvedIssueId, actorId) =>
        store.setStatus(
          resolvedProjectId,
          resolvedIssueId,
          payload.status,
          actorId,
          resolution,
          ignore,
        ),
    )
  }),
)

export const deleteIssue = HttpApiBuilder.handler(
  api,
  "issues",
  "deleteIssue",
  Effect.fn("issues.delete")(function* ({ params: { projectId, issueId } }) {
    const store = yield* IssueStore
    return {
      deleted: yield* mutateIssue(
        projectId,
        issueId,
        {},
        (resolvedProjectId, resolvedIssueId, actorId) =>
          store.delete(resolvedProjectId, resolvedIssueId, actorId),
      ),
    }
  }),
)
