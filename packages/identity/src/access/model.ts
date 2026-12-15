import { Schema } from "effect"

export const ORG_ROLE_VALUES = ["owner", "manager", "admin", "member", "billing"] as const

export const OrgRoleSchema = Schema.Literals(ORG_ROLE_VALUES)

export type OrgRole = typeof OrgRoleSchema.Type
