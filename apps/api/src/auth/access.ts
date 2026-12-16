import { DeniedError } from "@watchpost/failure"
import type { AuthScope, OrgRole } from "@watchpost/identity"
import { orgRoles } from "@watchpost/identity/db"
import { MembershipStore } from "@watchpost/identity/service"
import type { OrganizationId, ProjectId, ProjectSummary, TeamId } from "@watchpost/projects"
import { ProjectStore } from "@watchpost/projects/service"
import { Effect, Option } from "effect"

const TEAM_WIDE_ROLES: ReadonlySet<OrgRole> = new Set(["owner", "manager"])

const NO_STATEMENTS = { issue: [], project: [], alert: [] } as const

type Statements = {
  readonly issue: readonly string[]
  readonly project: readonly string[]
  readonly alert: readonly string[]
}

const statementsOf = (role: OrgRole): Statements =>
  role === "billing" ? NO_STATEMENTS : orgRoles[role].statements

const SCOPE_STATEMENTS = [
  ["project", "read", "project:read"],
  ["project", "update", "project:write"],
  ["issue", "read", "event:read"],
  ["issue", "write", "event:write"],
  ["alert", "read", "alert:read"],
  ["alert", "write", "alert:write"],
] as const satisfies readonly (readonly [keyof Statements, string, AuthScope])[]

export const issuePermissions = (role: OrgRole) => {
  const statements = statementsOf(role).issue
  return { read: statements.includes("read"), write: statements.includes("write") }
}

export const projectPermissions = (role: OrgRole) => {
  const statements = statementsOf(role).project
  return {
    read: statements.includes("read"),
    create: statements.includes("create"),
    update: statements.includes("update"),
    delete: statements.includes("delete"),
  }
}

export const scopesOf = (role: OrgRole): readonly AuthScope[] => {
  const statements = statementsOf(role)
  return SCOPE_STATEMENTS.flatMap(([resource, action, scope]) =>
    statements[resource].includes(action) ? [scope] : [],
  )
}

export type TeamAccess =
  | { readonly granted: OrgRole }
  | { readonly denied: "OutsideOrganization" | "ProjectWithoutTeams" | "NotInTeam" }

export const teamAccess = Effect.fn("auth.teamAccess")(function* (
  userId: string,
  project: { readonly organizationId: OrganizationId; readonly teamIds: readonly TeamId[] },
) {
  const memberships = yield* MembershipStore
  const role = yield* memberships.role(project.organizationId, userId)
  if (Option.isNone(role)) return { denied: "OutsideOrganization" } as const
  if (TEAM_WIDE_ROLES.has(role.value)) return { granted: role.value } as const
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
  if (!issuePermissions(role.value).read) {
    return { role: role.value, projects: [] as readonly ProjectSummary[] }
  }
  const projects = yield* ProjectStore.use((store) => store.list(organizationId))
  if (TEAM_WIDE_ROLES.has(role.value)) return { role: role.value, projects }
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

export const requireProjectsTeamAccess = Effect.fnUntraced(function* (
  userId: string,
  projectIds: readonly ProjectId[],
  detail?: string,
) {
  const projects = yield* ProjectStore
  for (const projectId of projectIds) {
    const granted = yield* teamAccess(userId, yield* projects.get(projectId))
    if ("denied" in granted) {
      return yield* new DeniedError({ detail: detail ?? "不在项目所属 team" })
    }
  }
  return yield* Effect.void
})
