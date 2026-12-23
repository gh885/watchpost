import { OrganizationIdSchema, ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

import { AuthScopeSchema } from "./permissions.ts"

export {
  AUTH_SCOPE_VALUES,
  AuthScopeSchema,
  ORG_ROLE_VALUES,
  OrgRoleSchema,
  PERMISSION_RESOURCES,
  isTeamWideRole,
  roleHasScope,
  scopesFromSelection,
  scopesOfRole,
  type AuthScope,
  type OrgRole,
  type PermissionLevelId,
  type PermissionResourceId,
  type PermissionSelection,
} from "./permissions.ts"

const EMAIL_PATTERN = /^[^\s@<>(),;:\\"[\]]+@[^\s@<>(),;:\\"[\]]+\.[^\s@<>(),;:\\"[\]]+$/u
export const EmailSchema = Schema.String.check(
  Schema.isMinLength(3),
  Schema.isMaxLength(254),
  Schema.isPattern(EMAIL_PATTERN),
)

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
