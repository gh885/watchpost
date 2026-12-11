import {
  asProblems,
  type CreateProjectArgs,
  type DeleteProjectArgs,
  Forbidden,
  InvalidRequest,
  type ListProjectsArgs,
  NotFound,
  Unauthenticated,
  type UpdateProjectArgs,
} from "@watchpost/contract"
import { Identity, MembershipStore, orgRoles, type OrgRole } from "@watchpost/identity"
import {
  type OrganizationId,
  ProjectStore,
  type ProjectSummary,
  profileOf,
  type TeamId,
} from "@watchpost/projects"
import { Effect, Option } from "effect"
import { HttpServerRequest } from "effect/http"
import { requireScope } from "../scopes.ts"

const projectView = (project: ProjectSummary, canWrite: boolean) => ({
  ...profileOf(project),
  canWrite,
})

const headersOf = (request: HttpServerRequest.HttpServerRequest) => new Headers(request.headers)

const requireSession = Effect.fn("api.requireSession")(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest
  const identity = yield* Identity
  const session = yield* identity.session(headersOf(request)).pipe(asProblems)
  if (Option.isNone(session)) return yield* new Unauthenticated({})
  return session.value
})

const requireRole = Effect.fn("api.requireRole")(function* (organizationId: OrganizationId) {
  const session = yield* requireSession()
  const memberships = yield* MembershipStore
  const role = yield* memberships.role(organizationId, session.userId).pipe(asProblems)
  if (Option.isNone(role)) return yield* new Forbidden({})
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
  const allowed = yield* memberships.organizationTeams(organizationId).pipe(asProblems)
  return teamIds.every((teamId) => allowed.has(teamId))
})

export const listProjects = Effect.fn("api.listProjects")(function* ({ query }: ListProjectsArgs) {
  const request = yield* HttpServerRequest.HttpServerRequest
  const identity = yield* Identity
  const memberships = yield* MembershipStore
  const store = yield* ProjectStore
  const session = yield* identity.session(headersOf(request)).pipe(asProblems)
  if (Option.isNone(session)) return yield* new Unauthenticated({})
  const role = yield* memberships.role(query.organizationId, session.value.userId).pipe(asProblems)
  if (Option.isNone(role)) return yield* new Forbidden({})
  if (role.value === "billing") return { projects: [] }
  const permissions = orgRoles[role.value].statements.issue
  if (!permissions.includes("read")) return { projects: [] }
  const projects = yield* store.list(query.organizationId).pipe(asProblems)
  const canReadAll = role.value === "owner" || role.value === "manager"
  const memberTeams = canReadAll
    ? undefined
    : yield* memberships
        .teams(session.value.userId, [...new Set(projects.flatMap((project) => project.teamIds))])
        .pipe(asProblems)
  const canWrite = permissions.includes("write")
  return {
    projects: projects
      .filter(
        (project) =>
          memberTeams === undefined || project.teamIds.some((teamId) => memberTeams.has(teamId)),
      )
      .map((project) => projectView(project, canWrite)),
  }
})

export const createProject = Effect.fn("api.createProject")(function* ({
  payload,
}: CreateProjectArgs) {
  const role = yield* requireRole(payload.organizationId)
  if (!permits(role, "create")) return yield* new Forbidden({})
  if (!(yield* knownTeams(payload.organizationId, payload.teamIds))) {
    return yield* new Forbidden({ detail: "team 不属于该组织" })
  }
  const store = yield* ProjectStore
  const project = yield* store
    .create({
      organizationId: payload.organizationId,
      slug: payload.slug,
      teamIds: payload.teamIds,
    })
    .pipe(asProblems)
  return projectView(project, true)
})

export const updateProject = Effect.fn("api.updateProject")(function* ({
  params,
  payload,
}: UpdateProjectArgs) {
  yield* requireScope("project:write")
  if (payload.slug === undefined && payload.teamIds === undefined) {
    return yield* new InvalidRequest({ detail: "没有需要修改的字段" })
  }
  const store = yield* ProjectStore
  const project = yield* store.get(params.projectId).pipe(asProblems)
  if (
    payload.teamIds !== undefined &&
    !(yield* knownTeams(project.organizationId, payload.teamIds))
  ) {
    return yield* new Forbidden({ detail: "team 不属于该组织" })
  }
  const updated = yield* store
    .update(params.projectId, {
      slug: Option.fromUndefinedOr(payload.slug),
      teamIds: Option.fromUndefinedOr(payload.teamIds),
    })
    .pipe(asProblems)
  if (Option.isNone(updated)) return yield* new NotFound({})
  return projectView(updated.value, true)
})

export const deleteProject = Effect.fn("api.deleteProject")(function* ({
  params,
}: DeleteProjectArgs) {
  yield* requireScope("project:write")
  const store = yield* ProjectStore
  return { deleted: yield* store.remove(params.projectId).pipe(asProblems) }
})
