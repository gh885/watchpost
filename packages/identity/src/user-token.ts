import { FAILURE_FIELDS, failureCodeSchema } from "@watchpost/model"
import { type ProjectId, ProjectIdSchema } from "@watchpost/projects/model"
import { Context, type Effect, type Option, Schema } from "effect"
import { AuthScopeSchema, type AuthScope } from "./scope.ts"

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

export class UserTokenError extends Schema.TaggedError<
  UserTokenError,
  { readonly brand: unique symbol }
>()("UserTokenError", {
  ...FAILURE_FIELDS,
  code: failureCodeSchema(["Invalid", "NotFound", "Unavailable", "Corrupt"]),
  cause: Schema.Defect(),
}) {}

export type CreateUserTokenInput = {
  readonly userId: string
  readonly name: Option.Option<string>
  readonly scopes: readonly AuthScope[]
  readonly projectIds: readonly ProjectId[]
  readonly expiresInDays: Option.Option<number>
}

export class UserTokenStore extends Context.Service<
  UserTokenStore,
  {
    readonly list: (userId: string) => Effect.Effect<readonly UserToken[], UserTokenError>
    readonly create: (input: CreateUserTokenInput) => Effect.Effect<IssuedUserToken, UserTokenError>
    readonly revoke: (userId: string, tokenId: string) => Effect.Effect<boolean, UserTokenError>
  }
>()("watchpost/identity/UserTokenStore") {}
