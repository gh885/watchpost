import type { PermissionLevelId, PermissionResourceId } from "@watchpost/identity"
import type { TFunction } from "i18next"

import { parseStrictInt } from "#/shared/lib/format.ts"

export function parseExpiryDays(raw: string): number | undefined {
  if (raw.trim() === "") return undefined
  return parseStrictInt(raw) ?? Number.NaN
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
