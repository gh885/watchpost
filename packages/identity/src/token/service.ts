import type { CorruptError, UnauthenticatedError, UnavailableError } from "@watchpost/failure"
import { Context, type Effect } from "effect"

import type { TokenAccess } from "./model.ts"

export type TokenError = CorruptError | UnauthenticatedError | UnavailableError

export class TokenStore extends Context.Service<
  TokenStore,
  {
    readonly authorize: (token: string) => Effect.Effect<TokenAccess, TokenError>
  }
>()("watchpost/identity/TokenStore") {}
