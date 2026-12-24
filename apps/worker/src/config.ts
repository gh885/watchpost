import {
  artifactsRetentionDays,
  authConsoleUrl,
  databaseUrl,
  dbMaxConnections,
  eventRetentionDays,
  logFormat,
  logLevel,
  port,
  positiveInt,
  smtpConfig,
} from "@watchpost/runtime"
import { Config, Effect, Schema, SchemaIssue } from "effect"

const inboxRetentionError = new Config.ConfigError(
  new Schema.SchemaError(
    new SchemaIssue.InvalidValue({
      message:
        "WORKER_INBOX_RETENTION_DAYS 不能大于 EVENT_RETENTION_DAYS：去重窗口超出保留期会让重复上报无法补回正文",
    }),
  ),
)

export const workerConfig = Config.all({
  healthPort: port("WORKER_HEALTH_PORT", 4402),
  concurrency: positiveInt("WORKER_CONCURRENCY", 4),
  transactionConcurrency: positiveInt("WORKER_TRANSACTION_CONCURRENCY", 4),
  itemConcurrency: positiveInt("WORKER_ITEM_CONCURRENCY", 2),
  leaseSeconds: positiveInt("WORKER_LEASE_SECONDS", 60),
  maxAttempts: positiveInt("WORKER_MAX_ATTEMPTS", 8),
  pollMilliseconds: positiveInt("WORKER_POLL_MILLISECONDS", 250),
  deliveryMaxAttempts: positiveInt("WORKER_DELIVERY_MAX_ATTEMPTS", 5),
  retryBackoffCapSeconds: positiveInt("WORKER_RETRY_BACKOFF_CAP_SECONDS", 300),
  eventRetentionDays,
  artifactsRetentionDays,
  inboxRetentionDays: positiveInt("WORKER_INBOX_RETENTION_DAYS", 30),
  allowPrivateWebhookTargets: Config.Boolean("WORKER_ALLOW_PRIVATE_WEBHOOKS").pipe(
    Config.withDefault(false),
  ),
  consoleUrl: authConsoleUrl,
  smtp: smtpConfig,
  logLevel,
  logFormat,
  dbMaxConnections: dbMaxConnections(10),
  databaseUrl,
}).pipe(
  Config.mapEffect((config) =>
    config.inboxRetentionDays > config.eventRetentionDays
      ? Effect.fail(inboxRetentionError)
      : Effect.succeed(config),
  ),
)
