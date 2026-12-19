import type { AuthScope } from "@watchpost/identity"

export const PERMISSION_GROUPS = [
  ["organization", ["org:read"]],
  ["project", ["project:read", "project:write"]],
  ["team", ["team:read"]],
  ["member", ["member:read"]],
  ["event", ["event:read", "event:write"]],
  ["alert", ["alert:read", "alert:write"]],
] as const satisfies readonly (readonly [string, readonly AuthScope[]])[]

export type PermissionGroupId = (typeof PERMISSION_GROUPS)[number][0]
export type PermissionLevel = "none" | "read" | "write"
export type PermissionLevels = Readonly<Record<string, PermissionLevel>>

export const collectScopes = (levels: PermissionLevels): readonly AuthScope[] =>
  PERMISSION_GROUPS.flatMap(([id, list]) => {
    const level = levels[id] ?? "none"
    return level === "none"
      ? []
      : list.filter((scope) => (level === "read" ? scope.endsWith(":read") : true))
  })

export const parseExpiryDays = (raw: string): number | undefined => {
  const trimmed = raw.trim()
  if (trimmed === "") return undefined
  if (!/^\d+$/.test(trimmed)) return Number.NaN
  return Number.parseInt(trimmed, 10)
}
