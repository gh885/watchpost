import { MAX_PAGE_LIMIT } from "@watchpost/contract"
import {
  artifactsRetentionDays,
  authBaseUrl,
  authConsoleUrl,
  authSocialProviders,
  authSecret,
  authTrustedOrigins,
  databaseUrl,
  dbMaxConnections,
  eventRetentionDays,
  ingestUrl,
  logFormat,
  logLevel,
  port,
} from "@watchpost/runtime"
import { Config, Schema } from "effect"

export const apiConfig = Config.all({
  port: port("API_PORT", 4401),
  pageSize: Config.schema(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_PAGE_LIMIT })),
    "PAGE_SIZE",
  ).pipe(Config.withDefault(50)),
  logLevel,
  logFormat,
  dbMaxConnections: dbMaxConnections(10),
  authBaseUrl,
  authConsoleUrl,
  authTrustedOrigins,
  authAllowSignup: Config.Boolean("AUTH_ALLOW_SIGNUP").pipe(Config.withDefault(true)),
  exposeDocs: Config.Boolean("API_EXPOSE_DOCS").pipe(Config.withDefault(true)),
  allowPrivateWebhookTargets: Config.Boolean("API_ALLOW_PRIVATE_WEBHOOKS").pipe(
    Config.withDefault(false),
  ),
  eventRetentionDays,
  artifactsRetentionDays,
  ingestUrl,
  databaseUrl,
  authSecret,
  authSocialProviders,
})
