import type { CorruptError, UnauthenticatedError, UnavailableError } from "@watchpost/failure"
import { Context, type Effect, Layer, type Option } from "effect"

import type { Session } from "./model.ts"

export type PasswordResetInput = {
  readonly email: string
  readonly url: string
}

export type PasswordResetError = CorruptError | UnavailableError

export class PasswordResetNotifier extends Context.Service<
  PasswordResetNotifier,
  {
    readonly notify: (input: PasswordResetInput) => Effect.Effect<void, PasswordResetError>
  }
>()("watchpost/identity/PasswordResetNotifier") {}

export const passwordResetNotifier = (
  notify: (input: PasswordResetInput) => Effect.Effect<void, PasswordResetError>,
): Layer.Layer<PasswordResetNotifier> => Layer.succeed(PasswordResetNotifier, { notify })

export type IdentityError = CorruptError | UnauthenticatedError | UnavailableError

export class Identity extends Context.Service<
  Identity,
  {
    readonly session: (headers: Headers) => Effect.Effect<Option.Option<Session>, IdentityError>
    readonly handler: (request: Request) => Effect.Effect<Response, IdentityError>
  }
>()("watchpost/identity/Identity") {}
