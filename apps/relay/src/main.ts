import { createServer } from "node:http"

import { NodeHttpServer } from "@effect/platform-node"
import { live as postgres } from "@watchpost/postgres"
import { GRACEFUL_SHUTDOWN_TIMEOUT, launch, observabilityLayer } from "@watchpost/runtime/runtime"
import { Layer } from "effect"

import { relayConfig } from "./config.ts"
import { relayServerLayer, relayStoresLayer } from "./layer.ts"

launch(relayConfig, (config) =>
  relayServerLayer({ maxBodyBytes: config.maxBodyBytes }).pipe(
    Layer.provide(
      relayStoresLayer({
        outcomeFlushMilliseconds: config.outcomeFlushMilliseconds,
        authCacheTtlSeconds: config.authCacheTtlSeconds,
      }),
    ),
    Layer.provide([
      postgres({ url: config.databaseUrl, maxConnections: config.dbMaxConnections }),
      NodeHttpServer.layer(() => createServer(), {
        port: config.port,
        gracefulShutdownTimeout: GRACEFUL_SHUTDOWN_TIMEOUT,
      }),
      observabilityLayer("watchpost-relay"),
    ]),
  ),
)
