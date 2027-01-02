import {
  TokenExpiresInDaysSchema,
  type PermissionLevelId,
  type PermissionResourceId,
} from "@watchpost/contract"
import type { TFunction } from "i18next"

import { nullableIntStringSchema } from "#/shared/schema.ts"

export const tokenExpiryDaysSchema = nullableIntStringSchema(TokenExpiresInDaysSchema, "invalid")

type SettingsLabel = (t: TFunction<"settings">) => string

const resourceLabels = {
  project: (t: TFunction<"settings">) => t("tokens.permissions.project"),
  event: (t: TFunction<"settings">) => t("tokens.permissions.event"),
  alert: (t: TFunction<"settings">) => t("tokens.permissions.alert"),
} satisfies Record<PermissionResourceId, SettingsLabel>

const resourceDescriptions = {
  project: (t: TFunction<"settings">) => t("tokens.permissions.projectDescription"),
  event: (t: TFunction<"settings">) => t("tokens.permissions.eventDescription"),
  alert: (t: TFunction<"settings">) => t("tokens.permissions.alertDescription"),
} satisfies Record<PermissionResourceId, SettingsLabel>

export function permissionResourceLabel(
  t: TFunction<"settings">,
  id: PermissionResourceId,
): string {
  return resourceLabels[id](t)
}

export function permissionResourceDescription(
  t: TFunction<"settings">,
  id: PermissionResourceId,
): string {
  return resourceDescriptions[id](t)
}

const levelLabels = {
  none: (t: TFunction<"settings">) => t("tokens.permissions.none"),
  read: (t: TFunction<"settings">) => t("tokens.permissions.read"),
  write: (t: TFunction<"settings">) => t("tokens.permissions.write"),
} satisfies Record<PermissionLevelId | "none", SettingsLabel>

export function permissionLevelLabel(
  t: TFunction<"settings">,
  level: PermissionLevelId | "none",
): string {
  return levelLabels[level](t)
}
