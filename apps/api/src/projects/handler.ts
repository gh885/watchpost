import {
  type CreateProjectArgs,
  type CreateProjectKeyArgs,
  CurrentProject,
  CurrentScopes,
  type DeleteProjectArgs,
  type DeleteProjectKeyArgs,
  type ListProjectKeysArgs,
  type ListProjectsArgs,
  type UpdateProjectArgs,
  type UpdateProjectKeyArgs,
} from "@watchpost/contract"
import { DeniedError, InvalidError, NotFoundError } from "@watchpost/failure"
import { MembershipStore } from "@watchpost/identity/service"
import { type OrganizationId, type ProjectSummary, type TeamId } from "@watchpost/projects"
import { ProjectKeyStore, ProjectStore } from "@watchpost/projects/service"
import { Effect, Option } from "effect"

import {
  issuePermissions,
  managesTeams,
  memberTeamsOf,
  projectPermissions,
  readsIssues,
  visibleProjects,
} from "../auth/access.ts"
import { requireScope } from "../auth/scopes.ts"
import { requireRole } from "../auth/session.ts"

const projectView = (
  project: ProjectSummary,
  permissions: { readonly canWrite: boolean; readonly canAdmin: boolean },
) => ({ ...project, ...permissions })

const knownTeams = Effect.fn("projects.knownTeams")(function* (
  organizationId: OrganizationId,
  teamIds: readonly TeamId[],
) {
  const memberships = yield* MembershipStore
  const allowed = yield* memberships.organizationTeams(organizationId)
  return teamIds.every((teamId) => allowed.has(teamId))
})

export const listProjects = Effect.fn("projects.list")(function* ({ query }: ListProjectsArgs) {
  const store = yield* ProjectStore
  const { role, userId } = yield* requireRole(query.organizationId)
  if (!readsIssues(role)) return { projects: [] }
  const projects = yield* store.list(query.organizationId)
  const visible = managesTeams(role)
    ? projects
    : visibleProjects(projects, yield* memberTeamsOf(userId, projects))
  const permissionsOf = {
    canWrite: issuePermissions(role).write,
    canAdmin: projectPermissions(role).update,
  }
  return { projects: visible.map((project) => projectView(project, permissionsOf)) }
})

export const createProject = Effect.fn("projects.create")(function* ({
  payload,
}: CreateProjectArgs) {
  const { role } = yield* requireRole(payload.organizationId)
  if (!projectPermissions(role).create) return yield* new DeniedError()
  if (!(yield* knownTeams(payload.organizationId, payload.teamIds))) {
    return yield* new DeniedError({ detail: "team 不属于该组织" })
  }
  const store = yield* ProjectStore
  const project = yield* store.create({
    organizationId: payload.organizationId,
    slug: payload.slug,
    platform: Option.fromUndefinedOr(payload.platform),
    teamIds: payload.teamIds,
  })
  return projectView(project, { canWrite: true, canAdmin: true })
})

export const updateProject = Effect.fn("projects.update")(function* ({
  params,
  payload,
}: UpdateProjectArgs) {
  yield* requireScope("project:write")
  if (
    payload.slug === undefined &&
    payload.platform === undefined &&
    payload.teamIds === undefined
  ) {
    return yield* new InvalidError({ detail: "没有需要修改的字段" })
  }
  const store = yield* ProjectStore
  const project = yield* store.get(params.projectId)
  if (
    payload.teamIds !== undefined &&
    !(yield* knownTeams(project.organizationId, payload.teamIds))
  ) {
    return yield* new DeniedError({ detail: "team 不属于该组织" })
  }
  const updated = yield* store.update(params.projectId, {
    slug: Option.fromUndefinedOr(payload.slug),
    platform: Option.fromUndefinedOr(payload.platform),
    teamIds: Option.fromUndefinedOr(payload.teamIds),
  })
  if (Option.isNone(updated)) return yield* new NotFoundError()
  const scopes = yield* CurrentScopes
  return projectView(updated.value, {
    canWrite: scopes.includes("event:write"),
    canAdmin: true,
  })
})

export const deleteProject = Effect.fn("projects.delete")(function* ({
  params,
}: DeleteProjectArgs) {
  yield* requireScope("project:write")
  const store = yield* ProjectStore
  return { deleted: yield* store.remove(params.projectId) }
})

export const listProjectKeys = Effect.fn("projects.listKeys")(function* (
  _args: ListProjectKeysArgs,
) {
  yield* requireScope("project:read")
  const projectId = yield* CurrentProject
  const store = yield* ProjectKeyStore
  return { keys: yield* store.list(projectId) }
})

export const createProjectKey = Effect.fn("projects.createKey")(function* ({
  payload,
}: CreateProjectKeyArgs) {
  yield* requireScope("project:write")
  const projectId = yield* CurrentProject
  const store = yield* ProjectKeyStore
  return yield* store.create({ projectId, name: Option.fromUndefinedOr(payload.name) })
})

export const updateProjectKey = Effect.fn("projects.updateKey")(function* ({
  params,
  payload,
}: UpdateProjectKeyArgs) {
  yield* requireScope("project:write")
  if (payload.name === undefined && payload.enabled === undefined) {
    return yield* new InvalidError({ detail: "没有需要修改的字段" })
  }
  const store = yield* ProjectKeyStore
  yield* Effect.annotateCurrentSpan({ publicKey: params.publicKey })
  const updated = yield* store.update(params.projectId, params.publicKey, {
    name: Option.fromUndefinedOr(payload.name),
    enabled: Option.fromUndefinedOr(payload.enabled),
  })
  if (Option.isNone(updated)) return yield* new NotFoundError()
  return updated.value
})

export const deleteProjectKey = Effect.fn("projects.deleteKey")(function* ({
  params,
}: DeleteProjectKeyArgs) {
  yield* requireScope("project:write")
  const store = yield* ProjectKeyStore
  yield* Effect.annotateCurrentSpan({ publicKey: params.publicKey })
  return {
    deleted: yield* store.remove(params.projectId, params.publicKey),
  }
})
