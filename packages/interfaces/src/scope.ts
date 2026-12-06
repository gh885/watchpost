import { Schema } from "effect"

export const AUTH_SCOPE_VALUES = [
  "org:read",
  "project:read",
  "project:write",
  "team:read",
  "member:read",
  "event:read",
  "event:write",
] as const

export const AuthScopeSchema = Schema.Literals(AUTH_SCOPE_VALUES)

export type AuthScope = typeof AuthScopeSchema.Type

export const READ_SCOPE_VALUES = [
  "org:read",
  "project:read",
  "team:read",
  "member:read",
  "event:read",
] as const satisfies ReadonlyArray<AuthScope>
