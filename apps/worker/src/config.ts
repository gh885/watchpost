import { databaseUrl as databaseUrlSecret, logLevel } from "@watchpost/config"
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
    retryBackoffCapSeconds: Config.schema(positive, "WORKER_RETRY_BACKOFF_CAP_SECONDS").pipe(
      Config.withDefault(300),
    ),
    nodeRetentionDays: Config.schema(positive, "WORKER_NODE_RETENTION_DAYS").pipe(
      Config.withDefault(30),
    ),
    inboxRetentionDays: Config.schema(positive, "WORKER_INBOX_RETENTION_DAYS").pipe(
      Config.withDefault(30),
    ),
    logLevel,
  })
  const databaseUrl = yield* databaseUrlSecret
  return { ...config, databaseUrl }
})
