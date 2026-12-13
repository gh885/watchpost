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
import { MembershipStore, orgRoles, type OrgRole } from "@watchpost/identity"
import { DeniedError, InvalidError, NotFoundError } from "@watchpost/model"
import {
  type OrganizationId,
  ProjectKeyStore,
  ProjectStore,
  type ProjectSummary,
  type TeamId,
} from "@watchpost/projects"
import { Effect, Option } from "effect"
import { requireRole } from "../auth/session.ts"
import { requireScope } from "../auth/scopes.ts"
import { handed } from "../http/problem.ts"

const projectView = (
  project: ProjectSummary,
  permissions: { readonly canWrite: boolean; readonly canAdmin: boolean },
) => ({ ...project, ...permissions })

const permits = (role: OrgRole, permission: "create" | "read" | "update" | "delete") => {
  if (role === "billing") return false
  const statements: readonly string[] = orgRoles[role].statements.project
  return statements.includes(permission)
}

const knownTeams = Effect.fn("api.knownTeams")(function* (
  organizationId: OrganizationId,
  teamIds: readonly TeamId[],
) {
  const memberships = yield* MembershipStore
  const allowed = yield* memberships.organizationTeams(organizationId)
  return teamIds.every((teamId) => allowed.has(teamId))
})

export const listProjects = handed(
  Effect.fn("api.listProjects")(function* ({ query }: ListProjectsArgs) {
    const memberships = yield* MembershipStore
    const store = yield* ProjectStore
    const { role, userId } = yield* requireRole(query.organizationId)
    if (role === "billing") return { projects: [] }
    const permissions = orgRoles[role].statements.issue
    if (!permissions.includes("read")) return { projects: [] }
    const projects = yield* store.list(query.organizationId)
    const canReadAll = role === "owner" || role === "manager"
    const memberTeams = canReadAll
      ? undefined
      : yield* memberships.teams(userId, [
          ...new Set(projects.flatMap((project) => project.teamIds)),
        ])
    const permissionsOf = {
      canWrite: permissions.includes("write"),
      canAdmin: permits(role, "update"),
    }
    return {
      projects: projects
        .filter(
          (project) =>
            memberTeams === undefined || project.teamIds.some((teamId) => memberTeams.has(teamId)),
        )
        .map((project) => projectView(project, permissionsOf)),
    }
  }),
)

export const createProject = handed(
  Effect.fn("api.createProject")(function* ({ payload }: CreateProjectArgs) {
    const { role } = yield* requireRole(payload.organizationId)
    if (!permits(role, "create")) return yield* new DeniedError()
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
  }),
)

export const updateProject = handed(
  Effect.fn("api.updateProject")(function* ({ params, payload }: UpdateProjectArgs) {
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
  }),
)

export const deleteProject = handed(
  Effect.fn("api.deleteProject")(function* ({ params }: DeleteProjectArgs) {
    yield* requireScope("project:write")
    const store = yield* ProjectStore
    return { deleted: yield* store.remove(params.projectId) }
  }),
)

export const listProjectKeys = handed(
  Effect.fn("api.listProjectKeys")(function* (_args: ListProjectKeysArgs) {
    yield* requireScope("project:read")
    const projectId = yield* CurrentProject
    const store = yield* ProjectKeyStore
    return { keys: yield* store.list(projectId) }
  }),
)

export const createProjectKey = handed(
  Effect.fn("api.createProjectKey")(function* ({ payload }: CreateProjectKeyArgs) {
    yield* requireScope("project:write")
    const projectId = yield* CurrentProject
    const store = yield* ProjectKeyStore
    return yield* store.create({ projectId, name: Option.fromUndefinedOr(payload.name) })
  }),
)

export const updateProjectKey = handed(
  Effect.fn("api.updateProjectKey")(function* ({ params, payload }: UpdateProjectKeyArgs) {
    yield* requireScope("project:write")
    if (payload.name === undefined && payload.enabled === undefined) {
      return yield* new InvalidError({ detail: "没有需要修改的字段" })
    }
    const store = yield* ProjectKeyStore
    const updated = yield* store.update(params.projectId, params.publicKey, {
      name: Option.fromUndefinedOr(payload.name),
      enabled: Option.fromUndefinedOr(payload.enabled),
    })
    if (Option.isNone(updated)) return yield* new NotFoundError()
    return updated.value
  }),
)

export const deleteProjectKey = handed(
  Effect.fn("api.deleteProjectKey")(function* ({ params }: DeleteProjectKeyArgs) {
    yield* requireScope("project:write")
    const store = yield* ProjectKeyStore
    return {
      deleted: yield* store.remove(params.projectId, params.publicKey),
    }
  }),
)
