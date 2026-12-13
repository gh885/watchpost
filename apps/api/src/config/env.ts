import { PAGE_LIMIT_MAX } from "@watchpost/contract"
import {
  artifactsRetentionDays,
  authBaseUrl,
  authConsoleUrl,
  authSocialProviders as authSocialProvidersValue,
  authSecret as authSecretValue,
  authTrustedOrigins,
  databaseUrl as databaseUrlSecret,
  eventRetentionDays,
  ingestUrl,
  logLevel,
  port,
} from "@watchpost/config"
import { Config, Effect, Schema } from "effect"

export const apiConfig = Effect.gen(function* () {
  const config = yield* Config.all({
    port: port("API_PORT", 4401),
    pageSize: Config.schema(
      Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: PAGE_LIMIT_MAX })),
      "PAGE_SIZE",
    ).pipe(Config.withDefault(50)),
    logLevel,
    authBaseUrl,
    authConsoleUrl,
    authTrustedOrigins,
    eventRetentionDays,
    artifactsRetentionDays,
    ingestUrl,
  })
  const databaseUrl = yield* databaseUrlSecret
  const authSecret = yield* authSecretValue
  const authSocialProviders = yield* authSocialProvidersValue
  return { ...config, databaseUrl, authSecret, authSocialProviders }
})
