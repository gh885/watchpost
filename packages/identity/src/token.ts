import { AuthScopeSchema } from "./scope.ts"
import { FAILURE_FIELDS, failureCodeSchema } from "@watchpost/model"
import { ProjectIdSchema } from "@watchpost/projects/model"
import { Context, type Effect, Schema } from "effect"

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

export class TokenError extends Schema.TaggedError<TokenError, { readonly brand: unique symbol }>()(
  "TokenError",
  {
    ...FAILURE_FIELDS,
    code: failureCodeSchema(["Unauthenticated", "Unavailable", "Corrupt"]),
    cause: Schema.Defect(),
  },
) {}

export class TokenStore extends Context.Service<
  TokenStore,
  {
    readonly authorize: (token: string) => Effect.Effect<TokenAccess, TokenError>
  }
>()("watchpost/identity/TokenStore") {}
