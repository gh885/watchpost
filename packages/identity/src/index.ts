import { OrganizationIdSchema, ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u
export const EmailSchema = Schema.String.check(Schema.isPattern(EMAIL_PATTERN))

export const ORG_ROLE_VALUES = ["owner", "manager", "admin", "member", "billing"] as const
export const OrgRoleSchema = Schema.Literals(ORG_ROLE_VALUES)
export type OrgRole = typeof OrgRoleSchema.Type

export const AUTH_SCOPE_VALUES = [
  "org:read",
  "project:read",
  "project:write",
  "team:read",
  "member:read",
  "event:read",
  "event:write",
  "alert:read",
  "alert:write",
] as const
export const AuthScopeSchema = Schema.Literals(AUTH_SCOPE_VALUES)
export type AuthScope = typeof AuthScopeSchema.Type

export const READ_SCOPE_VALUES = [
  "org:read",
  "project:read",
  "team:read",
  "member:read",
  "event:read",
  "alert:read",
] as const satisfies readonly AuthScope[]

export const SOCIAL_PROVIDER_VALUES = ["google", "github"] as const
export const SocialProviderSchema = Schema.Literals(SOCIAL_PROVIDER_VALUES)
export type SocialProvider = typeof SocialProviderSchema.Type

export const SessionSchema = Schema.Struct({
  userId: Schema.String,
  email: Schema.String,
  activeOrganizationId: Schema.OptionFromNullOr(Schema.String),
})
export type Session = typeof SessionSchema.Type

export const OrganizationRefSchema = Schema.Struct({
  organizationId: OrganizationIdSchema,
  slug: Schema.String,
  name: Schema.String,
})
export type OrganizationRef = typeof OrganizationRefSchema.Type

const TokenSubjectSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("user"), userId: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("organization"), organizationId: Schema.String }),
])
export type TokenSubject = typeof TokenSubjectSchema.Type

export const TokenAccessSchema = Schema.Struct({
  tokenId: Schema.String,
  subject: TokenSubjectSchema,
  scopes: Schema.Array(AuthScopeSchema),
  projectIds: Schema.Array(ProjectIdSchema),
})
export type TokenAccess = typeof TokenAccessSchema.Type

export const UserTokenSchema = Schema.Struct({
  tokenId: Schema.String.check(Schema.isUUID()),
  name: Schema.String,
  scopes: Schema.Array(AuthScopeSchema),
  projectIds: Schema.Array(ProjectIdSchema),
  expiresAt: Schema.OptionFromNullOr(Schema.Finite.check(Schema.isGreaterThan(0))),
  createdAt: Schema.Finite.check(Schema.isGreaterThan(0)),
})
export type UserToken = typeof UserTokenSchema.Type

export const IssuedUserTokenSchema = Schema.Struct({
  ...UserTokenSchema.fields,
  token: Schema.String,
})
export type IssuedUserToken = typeof IssuedUserTokenSchema.Type
