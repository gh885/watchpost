import { live as postgres } from "@watchpost/postgres"
import { launch } from "@watchpost/runtime/runtime"
import { Layer } from "effect"

import { actionConsumer } from "./action_consumer.ts"
import { workerConfig } from "./config.ts"
import { workerConsumersLayer, workerStoresLayer } from "./layer.ts"
import { pruner, snoozeExpiry } from "./pruner.ts"

launch(workerConfig, (config) =>
  Layer.mergeAll(
    workerConsumersLayer(config),
    actionConsumer(config),
    pruner(config.eventRetentionDays, config.inboxRetentionDays),
    snoozeExpiry,
  ).pipe(
    Layer.provide(workerStoresLayer({ artifactsRetentionDays: config.artifactsRetentionDays })),
    Layer.provide(postgres({ url: config.databaseUrl })),
  ),
)
