import { createServer } from "node:http"

import { NodeHttpServer } from "@effect/platform-node"
import { live as postgres } from "@watchpost/postgres"
import { GRACEFUL_SHUTDOWN_TIMEOUT, launch, observabilityLayer } from "@watchpost/runtime/runtime"
import { Layer } from "effect"

import { actionConsumer } from "./action-consumer.ts"
import { workerConfig } from "./config.ts"
import { cronClockSweep } from "./cron-clock.ts"
import { workerHealthLayer } from "./health.ts"
import { workerConsumersLayer, workerStoresLayer } from "./layer.ts"
import { pruner, snoozeExpiry } from "./pruner.ts"
import { uptimeChecker } from "./uptime-checker.ts"

launch(workerConfig, (config) =>
  Layer.mergeAll(
    workerHealthLayer,
    workerConsumersLayer(config),
    actionConsumer(config),
    cronClockSweep,
    uptimeChecker({ allowPrivateTargets: config.allowPrivateWebhookTargets }),
    pruner(config.eventRetentionDays, config.inboxRetentionDays),
    snoozeExpiry,
  ).pipe(
    Layer.provide(workerStoresLayer({ artifactsRetentionDays: config.artifactsRetentionDays })),
    Layer.provide([
      postgres({ url: config.databaseUrl, maxConnections: config.dbMaxConnections }),
      NodeHttpServer.layer(() => createServer(), {
        port: config.healthPort,
        gracefulShutdownTimeout: GRACEFUL_SHUTDOWN_TIMEOUT,
      }),
      observabilityLayer("watchpost-worker"),
    ]),
  ),
)
