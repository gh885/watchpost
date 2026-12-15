import { type AuthScope, type OrgRole } from "@watchpost/identity"
import { orgRoles } from "@watchpost/identity/db"
import { MembershipStore } from "@watchpost/identity/service"
import type { OrganizationId, TeamId } from "@watchpost/projects"
import { Effect, Option } from "effect"

const TEAM_WIDE_ROLES: ReadonlySet<OrgRole> = new Set(["owner", "manager"])

export const managesTeams = (role: OrgRole) => TEAM_WIDE_ROLES.has(role)

const NO_STATEMENTS = { issue: [], project: [], alert: [] } as const

type Statements = {
  readonly issue: readonly string[]
  readonly project: readonly string[]
  readonly alert: readonly string[]
}

const statementsOf = (role: OrgRole): Statements =>
  role === "billing" ? NO_STATEMENTS : orgRoles[role].statements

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

const alertPermissions = (role: OrgRole) => {
  const statements = statementsOf(role).alert
  return { read: statements.includes("read"), write: statements.includes("write") }
}

export const scopesOf = (role: OrgRole): readonly AuthScope[] => {
  const issues = issuePermissions(role)
  const projects = projectPermissions(role)
  const alerts = alertPermissions(role)
  return [
    ...(projects.read ? (["project:read"] as const) : []),
    ...(projects.update ? (["project:write"] as const) : []),
    ...(issues.read ? (["event:read"] as const) : []),
    ...(issues.write ? (["event:write"] as const) : []),
    ...(alerts.read ? (["alert:read"] as const) : []),
    ...(alerts.write ? (["alert:write"] as const) : []),
  ]
}

export const readsIssues = (role: OrgRole) => issuePermissions(role).read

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
  if (managesTeams(role.value)) return { granted: role.value } as const
  if (project.teamIds.length === 0) return { denied: "ProjectWithoutTeams" } as const
  const memberTeams = yield* memberships.teams(userId, project.teamIds)
  if (memberTeams.size === 0) return { denied: "NotInTeam" } as const
  return { granted: role.value } as const
})

export const memberTeamsOf = Effect.fn("auth.memberTeams")(function* (
  userId: string,
  projects: readonly { readonly teamIds: readonly TeamId[] }[],
) {
  const memberships = yield* MembershipStore
  return yield* memberships.teams(userId, [
    ...new Set(projects.flatMap((project) => project.teamIds)),
  ])
})

export const visibleProjects = <A extends { readonly teamIds: readonly TeamId[] }>(
  projects: readonly A[],
  memberTeams: ReadonlySet<TeamId>,
) => projects.filter((project) => project.teamIds.some((teamId) => memberTeams.has(teamId)))
