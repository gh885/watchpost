import { createServer } from "node:http"

import { NodeHttpServer } from "@effect/platform-node"
import { webhookHttpClientLayer } from "@watchpost/alerts/db"
import { live as postgres } from "@watchpost/postgres"
import { GRACEFUL_SHUTDOWN_TIMEOUT, launch, observabilityLayer } from "@watchpost/runtime/runtime"
import { Layer } from "effect"

import { actionConsumer } from "./alerts/action-consumer.ts"
import { workerConfig } from "./config.ts"
import { workerHealthLayer } from "./health.ts"
import { workerConsumersLayer, workerStoresLayer } from "./layer.ts"
import { cronClockSweep } from "./monitors/cron-clock.ts"
import { uptimeChecker } from "./monitors/uptime-checker.ts"
import { pruner, snoozeExpiry } from "./pruner.ts"
import { queueDepthMetrics } from "./queue/queue-metrics.ts"

launch(workerConfig, (config) =>
  Layer.mergeAll(
    workerHealthLayer,
    workerConsumersLayer(config),
    actionConsumer(config),
    cronClockSweep,
    uptimeChecker,
    queueDepthMetrics,
    pruner(config.eventRetentionDays, config.inboxRetentionDays),
    snoozeExpiry,
  ).pipe(
    Layer.provide(workerStoresLayer({ artifactsRetentionDays: config.artifactsRetentionDays })),
    Layer.provide([
      webhookHttpClientLayer({ allowPrivateTargets: config.allowPrivateWebhookTargets }),
      postgres({ url: config.databaseUrl, maxConnections: config.dbMaxConnections }),
      NodeHttpServer.layer(() => createServer(), {
        port: config.healthPort,
        gracefulShutdownTimeout: GRACEFUL_SHUTDOWN_TIMEOUT,
      }),
      observabilityLayer("watchpost-worker"),
    ]),
  ),
)
