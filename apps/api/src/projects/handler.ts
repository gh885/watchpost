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
import { Identity, MembershipStore, orgRoles, type OrgRole } from "@watchpost/identity"
import { DeniedError, InvalidError, NotFoundError, UnauthenticatedError } from "@watchpost/model"
import {
  type OrganizationId,
  ProjectKeyStore,
  ProjectStore,
  type ProjectSummary,
  type TeamId,
} from "@watchpost/projects"
import { Effect, Option } from "effect"
import { HttpServerRequest } from "effect/http"
import { requireScope } from "../scopes.ts"
import { handed } from "../handlers.ts"

const projectView = (
  project: ProjectSummary,
  permissions: { readonly canWrite: boolean; readonly canAdmin: boolean },
) => ({ ...project, ...permissions })

const headersOf = (request: HttpServerRequest.HttpServerRequest) => new Headers(request.headers)

const requireSession = Effect.fn("api.requireSession")(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest
  const identity = yield* Identity
  const session = yield* identity.session(headersOf(request))
  if (Option.isNone(session)) return yield* new UnauthenticatedError()
  return session.value
})

const requireRole = Effect.fn("api.requireRole")(function* (organizationId: OrganizationId) {
  const session = yield* requireSession()
  const memberships = yield* MembershipStore
  const role = yield* memberships.role(organizationId, session.userId)
  if (Option.isNone(role)) return yield* new DeniedError()
  return role.value
})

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
    const request = yield* HttpServerRequest.HttpServerRequest
    const identity = yield* Identity
    const memberships = yield* MembershipStore
    const store = yield* ProjectStore
    const session = yield* identity.session(headersOf(request))
    if (Option.isNone(session)) return yield* new UnauthenticatedError()
    const role = yield* memberships.role(query.organizationId, session.value.userId)
    if (Option.isNone(role)) return yield* new DeniedError()
    if (role.value === "billing") return { projects: [] }
    const permissions = orgRoles[role.value].statements.issue
    if (!permissions.includes("read")) return { projects: [] }
    const projects = yield* store.list(query.organizationId)
    const canReadAll = role.value === "owner" || role.value === "manager"
    const memberTeams = canReadAll
      ? undefined
      : yield* memberships.teams(session.value.userId, [
          ...new Set(projects.flatMap((project) => project.teamIds)),
        ])
    const permissionsOf = {
      canWrite: permissions.includes("write"),
      canAdmin: permits(role.value, "update"),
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
    const role = yield* requireRole(payload.organizationId)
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
