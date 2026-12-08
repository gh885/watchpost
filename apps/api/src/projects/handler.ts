import { asProblems, Forbidden, Unauthenticated } from "@watchpost/api"
import { Identity, MembershipStore, orgRoles } from "@watchpost/identity"
import type { OrganizationId } from "@watchpost/interfaces"
import { ProjectStore } from "@watchpost/projects"
import { Effect, Option } from "effect"
import { HttpServerRequest } from "effect/http"

export const listProjects = Effect.fn("api.listProjects")(function* ({
  query,
}: {
  readonly query: { readonly organizationId: OrganizationId }
}) {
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
  const accessible = yield* Effect.filter(projects, (project) =>
    role.value === "owner" || role.value === "manager"
      ? Effect.succeed(true)
      : memberships.inTeams(session.value.userId, project.teamIds).pipe(asProblems),
  )
  return {
    projects: accessible.map((project) => ({
      projectId: project.projectId,
      organizationId: project.organizationId,
      slug: project.slug,
      platform: project.platform,
      canWrite: permissions.includes("write"),
    })),
  }
})
