import type { CorruptError, UnavailableError } from "@watchpost/failure"

import { Context, type Effect, Layer } from "effect"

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
