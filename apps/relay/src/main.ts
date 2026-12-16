import { createServer } from "node:http"

import { NodeFileSystem, NodeHttpServer, NodeRuntime } from "@effect/platform-node"
import { launchWithConfig } from "@watchpost/config/runtime"
import { live as postgres } from "@watchpost/postgres"
import { ConfigProvider, Effect, Layer } from "effect"

import { relayConfig } from "./config.ts"
import { relayServerLayer, relayStoresLayer } from "./layer.ts"

const program = launchWithConfig(relayConfig, (config) =>
  relayServerLayer({ maxBodyBytes: config.maxBodyBytes }).pipe(
    Layer.provide(relayStoresLayer),
    Layer.provide([
      postgres({ url: config.databaseUrl }),
      NodeHttpServer.layer(() => createServer(), { port: config.port }),
    ]),
  ),
)

NodeRuntime.runMain(
  program.pipe(
    Effect.provide([ConfigProvider.layer(ConfigProvider.fromEnv()), NodeFileSystem.layer]),
  ),
)
