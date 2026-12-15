import type {
  CorruptError,
  InvalidError,
  NotFoundError,
  UnavailableError,
} from "@watchpost/failure"
import type { ProjectId } from "@watchpost/projects"
import { Context, type Effect, type Option } from "effect"

import type { AuthScope } from "../scope/model.ts"
import type { IssuedUserToken, UserToken } from "./model.ts"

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
