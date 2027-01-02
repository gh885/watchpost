import {
  TokenExpiresInDaysSchema,
  type PermissionLevelId,
  type PermissionResourceId,
} from "@watchpost/contract"
import type { TFunction } from "i18next"

import { nullableIntStringSchema } from "#/shared/schema.ts"

export const tokenExpiryDaysSchema = nullableIntStringSchema(TokenExpiresInDaysSchema, "invalid")

type SettingsLabel = (t: TFunction<"settings">) => string

const resourceLabels: Readonly<Record<PermissionResourceId, SettingsLabel>> = {
  project: (t: TFunction<"settings">) => t("tokens.permissions.project"),
  event: (t: TFunction<"settings">) => t("tokens.permissions.event"),
  alert: (t: TFunction<"settings">) => t("tokens.permissions.alert"),
}

const resourceDescriptions: Readonly<Record<PermissionResourceId, SettingsLabel>> = {
  project: (t: TFunction<"settings">) => t("tokens.permissions.projectDescription"),
  event: (t: TFunction<"settings">) => t("tokens.permissions.eventDescription"),
  alert: (t: TFunction<"settings">) => t("tokens.permissions.alertDescription"),
}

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

const levelLabels: Readonly<Record<PermissionLevelId | "none", SettingsLabel>> = {
  none: (t: TFunction<"settings">) => t("tokens.permissions.none"),
  read: (t: TFunction<"settings">) => t("tokens.permissions.read"),
  write: (t: TFunction<"settings">) => t("tokens.permissions.write"),
}

export function permissionLevelLabel(
  t: TFunction<"settings">,
  level: PermissionLevelId | "none",
): string {
  return levelLabels[level](t)
}
