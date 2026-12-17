import { NodeFileSystem, NodeRuntime } from "@effect/platform-node"
import { launchWithConfig } from "@watchpost/config/runtime"
import { live as postgres } from "@watchpost/postgres"
import { ConfigProvider, Effect, Layer } from "effect"

import { actionConsumer } from "./action_consumer.ts"
import { workerConfig } from "./config.ts"
import { workerConsumersLayer, workerStoresLayer } from "./layer.ts"
import { pruner, snoozeExpiry } from "./pruner.ts"

const program = launchWithConfig(workerConfig, (config) =>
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

NodeRuntime.runMain(
  program.pipe(
    Effect.provide([ConfigProvider.layer(ConfigProvider.fromEnv()), NodeFileSystem.layer]),
  ),
)
