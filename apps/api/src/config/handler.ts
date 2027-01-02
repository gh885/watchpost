import { api } from "@watchpost/contract"
import type { SocialProvider } from "@watchpost/identity"
import { Context, DateTime, Duration, Effect, Layer } from "effect"
import { HttpApiBuilder } from "effect/http-api"

class AuthProviders extends Context.Service<AuthProviders, readonly SocialProvider[]>()(
  "watchpost/api/AuthProviders",
) {}

class EventRetention extends Context.Service<EventRetention, number>()(
  "watchpost/api/EventRetention",
) {}

export const authProviders = (providers: readonly SocialProvider[]) =>
  Layer.succeed(AuthProviders, providers)

export const eventRetention = (days: number) => Layer.succeed(EventRetention, days)

export const configHandlers = HttpApiBuilder.group(api, "config", (handlers) =>
  Effect.gen(function* () {
    const socialProviders = yield* AuthProviders
    const days = yield* EventRetention
    return handlers.handleAll({
      getConfig: Effect.fn("config.public")(function* () {
        const now = yield* DateTime.now
        const retentionStart = DateTime.toEpochSeconds(
          DateTime.subtractDuration(now, Duration.days(days)),
        )
        return { socialProviders, eventRetentionStart: retentionStart }
      }),
    })
  }),
)
