import { createServer } from "node:http"

import { NodeHttpServer } from "@effect/platform-node"
import { live as postgres } from "@watchpost/postgres"
import { launch } from "@watchpost/runtime/runtime"
import { Layer } from "effect"

import { relayConfig } from "./config.ts"
import { relayServerLayer, relayStoresLayer } from "./layer.ts"

launch(relayConfig, (config) =>
  relayServerLayer({ maxBodyBytes: config.maxBodyBytes }).pipe(
    Layer.provide(relayStoresLayer),
    Layer.provide([
      postgres({ url: config.databaseUrl }),
      NodeHttpServer.layer(() => createServer(), { port: config.port }),
    ]),
  ),
)
