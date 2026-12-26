import {
  MAX_TOKEN_EXPIRES_DAYS,
  type PermissionLevelId,
  type PermissionResourceId,
} from "@watchpost/contract"
import type { TFunction } from "i18next"

import { nullableIntStringSchema } from "#/shared/schema.ts"

export const tokenExpiryDaysSchema = nullableIntStringSchema(
  (days) => days >= 1 && days <= MAX_TOKEN_EXPIRES_DAYS,
  0,
  "invalid",
)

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
