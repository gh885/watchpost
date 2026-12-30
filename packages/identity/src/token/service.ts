import type {
  CorruptError,
  InvalidError,
  NotFoundError,
  UnauthenticatedError,
  UnavailableError,
} from "@watchpost/failure"
import type { Database, Db } from "@watchpost/postgres"
import { Context, type Effect, type Option } from "effect"

import type { IssuedUserToken, TokenAccess, TokenIssueOptions, UserToken } from "./model.ts"

export type TokenError = CorruptError | UnauthenticatedError | UnavailableError

export class TokenStore extends Context.Service<
  TokenStore,
  {
    readonly authorize: (token: string) => Effect.Effect<TokenAccess, TokenError, Db>
  }
>()("watchpost/identity/TokenStore") {}

export type UserTokenError = CorruptError | InvalidError | NotFoundError | UnavailableError

export type CreateUserTokenInput = TokenIssueOptions & {
  readonly userId: string
  readonly name: Option.Option<UserToken["name"]>
}

export class UserTokenStore extends Context.Service<
  UserTokenStore,
  {
    readonly list: (userId: string) => Effect.Effect<readonly UserToken[], UserTokenError, Db>
    readonly create: (
      input: CreateUserTokenInput,
    ) => Effect.Effect<IssuedUserToken, UserTokenError, Database>
    readonly revoke: (userId: string, tokenId: string) => Effect.Effect<boolean, UserTokenError, Db>
  }
>()("watchpost/identity/UserTokenStore") {}
