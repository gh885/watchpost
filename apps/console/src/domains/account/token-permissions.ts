import type { PermissionLevelId, PermissionResourceId } from "@watchpost/identity"
import type { TFunction } from "i18next"

export function parseExpiryDays(raw: string): number | undefined {
  const trimmed = raw.trim()
  if (trimmed === "") return undefined
  if (!/^\d+$/.test(trimmed)) return Number.NaN
  const parsed = Number.parseInt(trimmed, 10)
  return Number.isSafeInteger(parsed) ? parsed : Number.NaN
}

export function permissionResourceLabel(
  t: TFunction<"settings">,
  id: PermissionResourceId,
): string {
  switch (id) {
    case "project":
      return t("tokens.permissions.project")
    case "event":
      return t("tokens.permissions.event")
    case "alert":
      return t("tokens.permissions.alert")
    default:
      return id satisfies never
  }
}

export function permissionResourceDescription(
  t: TFunction<"settings">,
  id: PermissionResourceId,
): string {
  switch (id) {
    case "project":
      return t("tokens.permissions.projectDescription")
    case "event":
      return t("tokens.permissions.eventDescription")
    case "alert":
      return t("tokens.permissions.alertDescription")
    default:
      return id satisfies never
  }
}

export function permissionLevelLabel(
  t: TFunction<"settings">,
  level: PermissionLevelId | "none",
): string {
  switch (level) {
    case "none":
      return t("tokens.permissions.none")
    case "read":
      return t("tokens.permissions.read")
    case "write":
      return t("tokens.permissions.write")
    default:
      return level satisfies never
  }
}
