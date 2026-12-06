import type { SocialProvider } from "@watchpost/interfaces"
import { Context, Effect, Layer } from "effect"

class AuthProviders extends Context.Service<AuthProviders, ReadonlyArray<SocialProvider>>()(
  "watchpost/api/AuthProviders",
) {}

export const authProviders = (providers: ReadonlyArray<SocialProvider>) =>
  Layer.succeed(AuthProviders, providers)

export const getConfig = Effect.fn("api.getConfig")(function* () {
  const socialProviders = yield* AuthProviders
  return { socialProviders }
})
