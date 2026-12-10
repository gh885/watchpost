import { asProblems, Forbidden, type ListProjectsArgs, Unauthenticated } from "@watchpost/contract"
import { Identity, MembershipStore, orgRoles } from "@watchpost/identity"

import { type ProjectSummary, ProjectStore, profileOf } from "@watchpost/projects"
import { Effect, Option } from "effect"
import { HttpServerRequest } from "effect/http"

const projectView = (project: ProjectSummary, canWrite: boolean) => ({
  ...profileOf(project),
  canWrite,
})

export const listProjects = Effect.fn("api.listProjects")(function* ({ query }: ListProjectsArgs) {
  const request = yield* HttpServerRequest.HttpServerRequest
  const identity = yield* Identity
  const memberships = yield* MembershipStore
  const store = yield* ProjectStore
  const session = yield* identity
    .session(new Headers(request.headers as Record<string, string>))
    .pipe(asProblems)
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
