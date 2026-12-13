import {
  artifactsRetentionDays,
  databaseUrl as databaseUrlSecret,
  eventRetentionDays,
  logLevel,
} from "@watchpost/config"
import { Config, Effect, Schema } from "effect"

const positive = Schema.Int.check(Schema.isGreaterThan(0))

export const workerConfig = Effect.gen(function* () {
  const config = yield* Config.all({
    concurrency: Config.schema(positive, "WORKER_CONCURRENCY").pipe(Config.withDefault(4)),
    leaseSeconds: Config.schema(positive, "WORKER_LEASE_SECONDS").pipe(Config.withDefault(60)),
    maxAttempts: Config.schema(positive, "WORKER_MAX_ATTEMPTS").pipe(Config.withDefault(8)),
    pollMilliseconds: Config.schema(positive, "WORKER_POLL_MILLISECONDS").pipe(
      Config.withDefault(250),
    ),
    deliveryMaxAttempts: Config.schema(positive, "WORKER_DELIVERY_MAX_ATTEMPTS").pipe(
      Config.withDefault(5),
    ),
    retryBackoffCapSeconds: Config.schema(positive, "WORKER_RETRY_BACKOFF_CAP_SECONDS").pipe(
      Config.withDefault(300),
    ),
    eventRetentionDays,
    artifactsRetentionDays,
    inboxRetentionDays: Config.schema(positive, "WORKER_INBOX_RETENTION_DAYS").pipe(
      Config.withDefault(30),
    ),
    logLevel,
  })
  const databaseUrl = yield* databaseUrlSecret
  if (config.inboxRetentionDays > config.eventRetentionDays)
    return yield* Effect.die(
      new Error(
        "WORKER_INBOX_RETENTION_DAYS 不能大于 EVENT_RETENTION_DAYS：去重窗口超出保留期会让重复上报无法补回正文",
      ),
    )
  return { ...config, databaseUrl }
})
