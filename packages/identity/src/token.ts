import {
  AUTH_SCOPE_VALUES,
  AuthScopeSchema,
  type AuthScope,
  FAILURE_FIELDS,
  type FailureCode,
  ProjectIdSchema,
  READ_SCOPE_VALUES,
} from "@watchpost/interfaces"
import { Context, type Effect, Schema } from "effect"

export { AUTH_SCOPE_VALUES, AuthScopeSchema, READ_SCOPE_VALUES }
export type { AuthScope }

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

const TOKEN_FAILURE_CODES = [
  "Unauthenticated",
  "Unavailable",
  "Corrupt",
] as const satisfies ReadonlyArray<FailureCode>

const TokenFailureCodeSchema = Schema.Literals(TOKEN_FAILURE_CODES)

export class TokenError extends Schema.TaggedError<TokenError, { readonly brand: unique symbol }>()(
  "TokenError",
  {
    ...FAILURE_FIELDS,
    code: TokenFailureCodeSchema,
    cause: Schema.Defect(),
  },
) {}

export class TokenStore extends Context.Service<
  TokenStore,
  {
    readonly authorize: (token: string) => Effect.Effect<TokenAccess, TokenError>
  }
>()("watchpost/identity/TokenStore") {}
