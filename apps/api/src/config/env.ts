import { PAGE_LIMIT_MAX } from "@watchpost/contract"
import {
  artifactsRetentionDays,
  authBaseUrl,
  authConsoleUrl,
  authSocialProviders,
  authSecret,
  authTrustedOrigins,
  databaseUrl,
  eventRetentionDays,
  ingestUrl,
  logLevel,
  port,
} from "@watchpost/runtime"
import { Config, Schema } from "effect"

export const apiConfig = Config.all({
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
  databaseUrl,
  authSecret,
  authSocialProviders,
})
