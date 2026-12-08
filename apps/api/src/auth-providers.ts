import type { SocialProvider } from "@watchpost/interfaces"
import { Context, Effect, Layer } from "effect"

class AuthProviders extends Context.Service<AuthProviders, readonly SocialProvider[]>()(
  "watchpost/api/AuthProviders",
) {}

export const authProviders = (providers: readonly SocialProvider[]) =>
  Layer.succeed(AuthProviders, providers)

export const getConfig = Effect.fn("api.getConfig")(function* () {
  const socialProviders = yield* AuthProviders
  return { socialProviders }
})
