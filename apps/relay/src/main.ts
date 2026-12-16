import { createServer } from "node:http"

import { NodeFileSystem, NodeHttpServer, NodeRuntime } from "@effect/platform-node"
import { launchWithConfig, problemErrorReporter } from "@watchpost/config/runtime"
import { ingestQueueLayer, outcomeStoreLayer } from "@watchpost/inbox/db"
import { live as postgres } from "@watchpost/postgres"
import { projectStoreLayer } from "@watchpost/projects/db"
import { ConfigProvider, Effect, Layer } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { HttpRouter } from "effect/http"

import { apiRoutes } from "./api.ts"
import { relayConfig } from "./config.ts"
import { buildMiddleware } from "./http/middleware.ts"

const program = launchWithConfig(relayConfig, (config) =>
  HttpRouter.serve(apiRoutes, {
    middleware: buildMiddleware(config.maxBodyBytes),
  }).pipe(
    Layer.provide([problemErrorReporter, ingestQueueLayer, outcomeStoreLayer, projectStoreLayer]),
    Layer.provide([
      Digest.layerWebCrypto,
      SecureRandom.layerWebCrypto,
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
