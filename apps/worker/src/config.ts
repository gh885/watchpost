import {
  artifactsRetentionDays,
  databaseUrl,
  eventRetentionDays,
  logLevel,
} from "@watchpost/runtime"
import { Config, Effect, Schema, SchemaIssue } from "effect"

const positive = Schema.Int.check(Schema.isGreaterThan(0))

const positiveInt = (name: string, fallback: number) =>
  Config.schema(positive, name).pipe(Config.withDefault(fallback))

const inboxRetentionError = new Config.ConfigError(
  new Schema.SchemaError(
    new SchemaIssue.InvalidValue({
      message:
        "WORKER_INBOX_RETENTION_DAYS 不能大于 EVENT_RETENTION_DAYS：去重窗口超出保留期会让重复上报无法补回正文",
    }),
  ),
)

export const workerConfig = Config.all({
  concurrency: positiveInt("WORKER_CONCURRENCY", 4),
  leaseSeconds: positiveInt("WORKER_LEASE_SECONDS", 60),
  maxAttempts: positiveInt("WORKER_MAX_ATTEMPTS", 8),
  pollMilliseconds: positiveInt("WORKER_POLL_MILLISECONDS", 250),
  deliveryMaxAttempts: positiveInt("WORKER_DELIVERY_MAX_ATTEMPTS", 5),
  retryBackoffCapSeconds: positiveInt("WORKER_RETRY_BACKOFF_CAP_SECONDS", 300),
  eventRetentionDays,
  artifactsRetentionDays,
  inboxRetentionDays: positiveInt("WORKER_INBOX_RETENTION_DAYS", 30),
  logLevel,
  databaseUrl,
}).pipe(
  Config.mapEffect((config) =>
    config.inboxRetentionDays > config.eventRetentionDays
      ? Effect.fail(inboxRetentionError)
      : Effect.succeed(config),
  ),
)
