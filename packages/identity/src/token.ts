import type { CorruptError, UnauthenticatedError, UnavailableError } from "@watchpost/failure"
import { ProjectIdSchema } from "@watchpost/projects/model"
import { Context, type Effect, Schema } from "effect"

import { AuthScopeSchema } from "./scope.ts"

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

export type TokenError = CorruptError | UnauthenticatedError | UnavailableError

export class TokenStore extends Context.Service<
  TokenStore,
  {
    readonly authorize: (token: string) => Effect.Effect<TokenAccess, TokenError>
  }
>()("watchpost/identity/TokenStore") {}
