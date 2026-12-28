import { ProjectIdSchema } from "@watchpost/projects"
import { Schema, Struct, type Option } from "effect"

import { AuthScopeSchema } from "../access/permissions.ts"

export const MAX_TOKEN_NAME_LENGTH = 100
export const MAX_TOKEN_EXPIRES_DAYS = 365
export const TokenExpiresInDaysSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: MAX_TOKEN_EXPIRES_DAYS }),
)

export const TokenSubjectSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("user"), userId: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("organization"), organizationId: Schema.String }),
])
  .annotate({ identifier: "TokenSubject", title: "令牌主体", description: "令牌所属的用户或组织" })
  .pipe(Schema.toTaggedUnion("kind"))
export type TokenSubject = typeof TokenSubjectSchema.Type

export const TokenIdSchema = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("TokenId"))
export type TokenId = typeof TokenIdSchema.Type

export const TokenAccessSchema = Schema.Struct({
  tokenId: TokenIdSchema,
  name: Schema.String,
  subject: TokenSubjectSchema,
  scopes: Schema.Array(AuthScopeSchema),
  projectIds: Schema.Array(ProjectIdSchema),
}).annotate({
  identifier: "TokenAccess",
  title: "令牌访问上下文",
  description: "请求鉴权使用的令牌访问信息",
})
export type TokenAccess = typeof TokenAccessSchema.Type

export type TokenIssueOptions = Pick<TokenAccess, "scopes" | "projectIds"> & {
  readonly expiresInDays: Option.Option<typeof TokenExpiresInDaysSchema.Type>
}

export const UserTokenSchema = Schema.Struct({
  ...Struct.omit(TokenAccessSchema.fields, ["subject"]),
  expiresAt: Schema.OptionFromNullOr(Schema.Finite.check(Schema.isGreaterThan(0))),
  createdAt: Schema.Finite.check(Schema.isGreaterThan(0)),
}).annotate({
  identifier: "UserToken",
  title: "用户令牌",
  description: "用户令牌的元数据（不含明文）",
})
export type UserToken = typeof UserTokenSchema.Type

export const IssuedUserTokenSchema = Schema.Struct({
  ...UserTokenSchema.fields,
  token: Schema.RedactedFromValue(Schema.String),
}).annotate({
  identifier: "IssuedUserToken",
  title: "新签发用户令牌",
  description: "创建令牌时一次性返回的明文令牌",
})
export type IssuedUserToken = typeof IssuedUserTokenSchema.Type
