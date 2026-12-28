import type {
  DeleteIssueArgs,
  SetIssueAssigneeArgs,
  SetIssuePriorityArgs,
  SetIssueStatusArgs,
  SetIssuesPriorityArgs,
  SetIssuesStatusArgs,
} from "@watchpost/contract"
import { InvalidError } from "@watchpost/failure"
import type { MembershipStore } from "@watchpost/identity/service"
import type { IssueIgnoreInput, IssueStore } from "@watchpost/issues/service"
import type { ProjectStore } from "@watchpost/projects/service"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Effect, Option } from "effect"

import { requireProject } from "../auth/scopes.ts"
import type { IssueAccess } from "./access.ts"

type IgnoreFields = Pick<
  SetIssueStatusArgs["payload"],
  "ignoreDuration" | "ignoreCount" | "ignoreWindow" | "ignoreUserCount" | "ignoreUserWindow"
>

const opt = Option.fromUndefinedOr

const ignoreInput = (payload: IgnoreFields): Option.Option<IssueIgnoreInput> =>
  payload.ignoreDuration === undefined &&
  payload.ignoreCount === undefined &&
  payload.ignoreWindow === undefined &&
  payload.ignoreUserCount === undefined &&
  payload.ignoreUserWindow === undefined
    ? Option.none()
    : Option.some({
        duration: opt(payload.ignoreDuration),
        count: opt(payload.ignoreCount),
        window: opt(payload.ignoreWindow),
        userCount: opt(payload.ignoreUserCount),
        userWindow: opt(payload.ignoreUserWindow),
      })

export interface IssueTriageDeps {
  readonly store: IssueStore["Service"]
  readonly projects: ProjectStore["Service"]
  readonly memberships: MembershipStore["Service"]
  readonly access: IssueAccess
}

export const makeIssueTriageHandlers = ({
  store,
  projects,
  memberships,
  access: { mutateIssue, batchIssues },
}: IssueTriageDeps) => ({
  setIssuePriority: Effect.fn("issues.setPriority")(function* ({
    params,
    payload,
  }: Pick<SetIssuePriorityArgs, "payload"> & {
    readonly params: Pick<SetIssuePriorityArgs["params"], "issueId">
  }) {
    return yield* mutateIssue(
      params.issueId,
      { priority: payload.priority },
      (projectId, issueId, actorId) =>
        store.setPriority(projectId, issueId, payload.priority, actorId),
    )
  }),
  setIssueAssignee: Effect.fn("issues.setAssignee")(function* ({
    params,
    payload,
  }: Pick<SetIssueAssigneeArgs, "payload"> & {
    readonly params: Pick<SetIssueAssigneeArgs["params"], "issueId">
  }) {
    const projectId = yield* requireProject("event:write")
    if (Option.isSome(payload.assigneeId)) {
      const project = yield* projects.get(projectId)
      const role = yield* memberships.role(project.organizationId, payload.assigneeId.value)
      if (Option.isNone(role)) {
        return yield* new InvalidError({ detail: "指派用户不属于该项目所属组织" })
      }
    }
    return yield* mutateIssue(params.issueId, {}, (resolvedProjectId, issueId, actorId) =>
      store.setAssignee(resolvedProjectId, issueId, payload.assigneeId, actorId),
    )
  }),
  setIssuesStatus: Effect.fn("issues.setStatuses")(function* ({
    payload,
  }: Pick<SetIssuesStatusArgs, "payload">) {
    const ignore = ignoreInput(payload)
    return yield* batchIssues(
      payload.issueIds,
      { status: payload.status },
      (projectId, issueId, actorId) =>
        store.setStatus(projectId, issueId, payload.status, actorId, Option.none(), ignore),
    )
  }),
  setIssuesPriority: Effect.fn("issues.setPriorities")(function* ({
    payload,
  }: Pick<SetIssuesPriorityArgs, "payload">) {
    return yield* batchIssues(
      payload.issueIds,
      { priority: payload.priority },
      (projectId, issueId, actorId) =>
        store.setPriority(projectId, issueId, payload.priority, actorId),
    )
  }),
  setIssueStatus: Effect.fn("issues.setStatus")(function* ({
    params,
    payload,
  }: Pick<SetIssueStatusArgs, "payload"> & {
    readonly params: Pick<SetIssueStatusArgs["params"], "issueId">
  }) {
    const resolution =
      payload.resolvedInNextRelease === true
        ? Option.some({
            type: "in_next_release" as const,
            anchorAt: yield* nowEpochSeconds,
          })
        : Option.none()
    const ignore = ignoreInput(payload)
    return yield* mutateIssue(
      params.issueId,
      { status: payload.status },
      (projectId, issueId, actorId) =>
        store.setStatus(projectId, issueId, payload.status, actorId, resolution, ignore),
    )
  }),
  deleteIssue: Effect.fn("issues.delete")(function* ({
    params,
  }: {
    readonly params: Pick<DeleteIssueArgs["params"], "issueId">
  }) {
    return {
      deleted: yield* mutateIssue(params.issueId, {}, (projectId, issueId, actorId) =>
        store.delete(projectId, issueId, actorId),
      ),
    }
  }),
})
