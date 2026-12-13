import type { SocialProvider } from "@watchpost/identity"
import { Context, DateTime, Duration, Effect, Layer } from "effect"

class AuthProviders extends Context.Service<AuthProviders, readonly SocialProvider[]>()(
  "watchpost/api/AuthProviders",
) {}

class EventRetention extends Context.Service<EventRetention, number>()(
  "watchpost/api/EventRetention",
) {}

export const authProviders = (providers: readonly SocialProvider[]) =>
  Layer.succeed(AuthProviders, providers)

export const eventRetention = (days: number) => Layer.succeed(EventRetention, days)

export const getConfig = Effect.fn("api.getConfig")(function* () {
  const socialProviders = yield* AuthProviders
  const days = yield* EventRetention
  const retentionStart = DateTime.toEpochMillis(
    DateTime.subtractDuration(yield* DateTime.now, Duration.days(days)),
  )
  return { socialProviders, eventRetentionStart: Math.floor(retentionStart / 1000) }
})
