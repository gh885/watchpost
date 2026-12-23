import { Schema } from "effect"

export const ORG_ROLE_VALUES = ["owner", "manager", "admin", "member", "billing"] as const
export const OrgRoleSchema = Schema.Literals(ORG_ROLE_VALUES)
export type OrgRole = typeof OrgRoleSchema.Type

const RESOURCE_LEVELS = {
  project: [
    { id: "read", scope: "project:read", readonly: true },
    { id: "write", scope: "project:write", readonly: false },
  ],
  event: [
    { id: "read", scope: "event:read", readonly: true },
    { id: "write", scope: "event:write", readonly: false },
  ],
  alert: [
    { id: "read", scope: "alert:read", readonly: true },
    { id: "write", scope: "alert:write", readonly: false },
  ],
} as const

export const PERMISSION_RESOURCES = [
  { id: "project", levels: RESOURCE_LEVELS.project },
  { id: "event", levels: RESOURCE_LEVELS.event },
  { id: "alert", levels: RESOURCE_LEVELS.alert },
] as const

export type PermissionResourceId = (typeof PERMISSION_RESOURCES)[number]["id"]
export type PermissionLevelId = (typeof PERMISSION_RESOURCES)[number]["levels"][number]["id"]
export type AuthScope = (typeof PERMISSION_RESOURCES)[number]["levels"][number]["scope"]

export type PermissionSelection = {
  readonly [R in PermissionResourceId]?: (typeof RESOURCE_LEVELS)[R][number]["id"] | "none"
}

export const AUTH_SCOPE_VALUES: readonly AuthScope[] = PERMISSION_RESOURCES.flatMap((resource) =>
  resource.levels.map((level) => level.scope),
)
export const AuthScopeSchema = Schema.Literals(AUTH_SCOPE_VALUES)

const READ_SCOPES: ReadonlySet<AuthScope> = new Set(
  PERMISSION_RESOURCES.flatMap((resource) =>
    resource.levels.filter((level) => level.readonly).map((level) => level.scope),
  ),
)

export const isReadScope = (scope: AuthScope): boolean => READ_SCOPES.has(scope)

export const normalizeScopes = (scopes: readonly AuthScope[]): readonly AuthScope[] => {
  const present = new Set(scopes)
  return AUTH_SCOPE_VALUES.filter((scope) => present.has(scope))
}

const levelsUpTo = <const L extends readonly { readonly id: PermissionLevelId }[]>(
  levels: L,
  selected: L[number]["id"] | "none" | undefined,
): readonly L[number][] => {
  if (selected === undefined || selected === "none") return []
  const index = levels.findIndex((level) => level.id === selected)
  return index < 0 ? [] : levels.slice(0, index + 1)
}

export const scopesFromSelection = (selection: PermissionSelection): readonly AuthScope[] =>
  PERMISSION_RESOURCES.flatMap((resource) =>
    levelsUpTo(resource.levels, selection[resource.id]).map((level) => level.scope),
  )

type RoleGrant = {
  readonly teamWide: boolean
  readonly access: {
    readonly [R in PermissionResourceId]?: (typeof RESOURCE_LEVELS)[R][number]["id"]
  }
}

const ROLE_GRANTS = {
  owner: {
    teamWide: true,
    access: { project: "write", event: "write", alert: "write" },
  },
  manager: {
    teamWide: true,
    access: { project: "write", event: "write", alert: "write" },
  },
  admin: {
    teamWide: false,
    access: { project: "write", event: "write", alert: "write" },
  },
  member: {
    teamWide: false,
    access: { project: "read", event: "write", alert: "read" },
  },
  billing: {
    teamWide: false,
    access: {},
  },
} as const satisfies Record<OrgRole, RoleGrant>

const ROLE_SCOPES: Readonly<Record<OrgRole, readonly AuthScope[]>> = {
  owner: scopesFromSelection(ROLE_GRANTS.owner.access),
  manager: scopesFromSelection(ROLE_GRANTS.manager.access),
  admin: scopesFromSelection(ROLE_GRANTS.admin.access),
  member: scopesFromSelection(ROLE_GRANTS.member.access),
  billing: scopesFromSelection(ROLE_GRANTS.billing.access),
}

export const scopesOfRole = (role: OrgRole): readonly AuthScope[] => ROLE_SCOPES[role]

export const roleHasScope = (role: OrgRole, scope: AuthScope): boolean =>
  ROLE_SCOPES[role].includes(scope)

export const isTeamWideRole = (role: OrgRole): boolean => ROLE_GRANTS[role].teamWide

export const RESOURCE_STATEMENTS = {
  project: RESOURCE_LEVELS.project.map((level) => level.id),
  event: RESOURCE_LEVELS.event.map((level) => level.id),
  alert: RESOURCE_LEVELS.alert.map((level) => level.id),
} satisfies Record<PermissionResourceId, readonly PermissionLevelId[]>

export const roleResourceStatements = (role: OrgRole) => {
  const access: RoleGrant["access"] = ROLE_GRANTS[role].access
  return {
    project: levelsUpTo(RESOURCE_LEVELS.project, access.project).map((level) => level.id),
    event: levelsUpTo(RESOURCE_LEVELS.event, access.event).map((level) => level.id),
    alert: levelsUpTo(RESOURCE_LEVELS.alert, access.alert).map((level) => level.id),
  } satisfies Record<PermissionResourceId, readonly PermissionLevelId[]>
}
