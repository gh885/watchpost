import type { CorruptError, UnauthenticatedError, UnavailableError } from "@watchpost/failure"
import { Context, type Effect, type Option } from "effect"

import type { Session } from "./model.ts"

export type IdentityError = CorruptError | UnauthenticatedError | UnavailableError

export class Identity extends Context.Service<
  Identity,
  {
    readonly session: (headers: Headers) => Effect.Effect<Option.Option<Session>, IdentityError>
    readonly handler: (request: Request) => Effect.Effect<Response, IdentityError>
  }
>()("watchpost/identity/Identity") {}
