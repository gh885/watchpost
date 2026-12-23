import type {
  CorruptError,
  InvalidError,
  NotFoundError,
  UnauthenticatedError,
  UnavailableError,
} from "@watchpost/failure"
import type { ProjectId } from "@watchpost/projects"
import { Context, type Effect, type Option } from "effect"

import type { AuthScope } from "../access/permissions.ts"
import type { IssuedUserToken, TokenAccess, UserToken } from "./model.ts"

export type TokenError = CorruptError | UnauthenticatedError | UnavailableError

export class TokenStore extends Context.Service<
  TokenStore,
  {
    readonly authorize: (token: string) => Effect.Effect<TokenAccess, TokenError>
  }
>()("watchpost/identity/TokenStore") {}

export type UserTokenError = CorruptError | InvalidError | NotFoundError | UnavailableError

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
