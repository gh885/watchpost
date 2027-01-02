import { DeniedError } from "@watchpost/failure"
import { isTeamWideRole, roleHasScope, type OrgRole } from "@watchpost/identity"
import { MembershipStore } from "@watchpost/identity/db"
import type { ProjectDescriptor, ProjectSummary } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/db"
import type { OrganizationId, ProjectId, TeamId } from "@watchpost/wire"
import { Effect, Option } from "effect"

export type TeamAccess =
  | { readonly granted: OrgRole }
  | { readonly denied: "OutsideOrganization" | "ProjectWithoutTeams" | "NotInTeam" }

export const narrowProjectIds = (
  readable: readonly ProjectId[],
  wanted: readonly ProjectId[] | undefined,
): readonly ProjectId[] =>
  wanted === undefined ? readable : readable.filter((id) => wanted.includes(id))

export const teamAccess = Effect.fn("auth.teamAccess")(function* (
  userId: string,
  project: Pick<ProjectDescriptor, "organizationId" | "teamIds">,
) {
  const memberships = yield* MembershipStore
  const role = yield* memberships.role(project.organizationId, userId)
  if (Option.isNone(role)) return { denied: "OutsideOrganization" } as const
  if (isTeamWideRole(role.value)) return { granted: role.value } as const
  if (project.teamIds.length === 0) return { denied: "ProjectWithoutTeams" } as const
  const memberTeams = yield* memberships.teams(userId, project.teamIds)
  return memberTeams.size === 0
    ? ({ denied: "NotInTeam" } as const)
    : ({ granted: role.value } as const)
})

export const readableOrganizationProjects = Effect.fn("auth.readableProjects")(function* (
  organizationId: OrganizationId,
  userId: string,
) {
  const memberships = yield* MembershipStore
  const role = yield* memberships.role(organizationId, userId)
  if (Option.isNone(role)) return yield* new DeniedError()
  if (!roleHasScope(role.value, "event:read")) {
    return { role: role.value, projects: [] as readonly ProjectSummary[] }
  }
  const projects = yield* ProjectStore.use((store) => store.list(organizationId))
  if (isTeamWideRole(role.value)) return { role: role.value, projects }
  const memberTeams = yield* memberships.teams(userId, [
    ...new Set(projects.flatMap((project) => project.teamIds)),
  ])
  return {
    role: role.value,
    projects: projects.filter((project) =>
      project.teamIds.some((teamId) => memberTeams.has(teamId)),
    ),
  }
})

export const requireTargetTeamMembership = Effect.fnUntraced(function* (
  organizationId: OrganizationId,
  userId: string,
  teamIds: readonly TeamId[],
) {
  const memberships = yield* MembershipStore
  const role = yield* memberships.role(organizationId, userId)
  if (Option.isNone(role)) return yield* new DeniedError()
  if (isTeamWideRole(role.value)) return yield* Effect.void
  const unique = [...new Set(teamIds)]
  const memberTeams = yield* memberships.teams(userId, unique)
  if (memberTeams.size !== unique.length) {
    return yield* new DeniedError({ detail: "只能关联所属 team" })
  }
  return yield* Effect.void
})

export const requireProjectsTeamAccess = Effect.fnUntraced(function* (
  userId: string,
  projectIds: readonly ProjectId[],
  detail?: string,
) {
  const projects = yield* ProjectStore
  for (const projectId of projectIds) {
    const project = yield* projects.get(projectId)
    const granted = yield* teamAccess(userId, project)
    if ("denied" in granted) {
      return yield* new DeniedError({ detail: detail ?? "不在项目所属 team" })
    }
  }
  return yield* Effect.void
})
