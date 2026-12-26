import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

import { AuthScopeSchema } from "../access/permissions.ts"

export const MAX_TOKEN_NAME_LENGTH = 100
export const MAX_TOKEN_EXPIRES_DAYS = 365
export const TokenExpiresInDaysSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: MAX_TOKEN_EXPIRES_DAYS }),
)

const TokenSubjectSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("user"), userId: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("organization"), organizationId: Schema.String }),
])
export type TokenSubject = typeof TokenSubjectSchema.Type

export const TokenAccessSchema = Schema.Struct({
  tokenId: Schema.String,
  name: Schema.String,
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
