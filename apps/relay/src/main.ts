import { createServer } from "node:http"

import { NodeFileSystem, NodeHttpServer, NodeRuntime } from "@effect/platform-node"
import { postgres as ingest } from "@watchpost/inbox/postgres"
import { postgres as outcomes } from "@watchpost/inbox/postgres/outcomes"
import { live as postgres } from "@watchpost/postgres"
import { postgres as projects } from "@watchpost/projects/postgres"
import { ConfigProvider, Effect, ErrorReporter, Layer, References } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { HttpRouter } from "effect/http"

import { apiRoutes } from "./api.ts"
import { relayConfig } from "./config.ts"
import { buildMiddleware } from "./http/middleware.ts"
import { reporting } from "./http/reporting.ts"

const program = Effect.gen(function* () {
  const config = yield* relayConfig
  const context = yield* Effect.context()
  const appLayer = HttpRouter.serve(apiRoutes, {
    middleware: buildMiddleware(config.maxBodyBytes),
  }).pipe(
    Layer.provide(ErrorReporter.layer([reporting(context)])),
    Layer.provide([ingest, outcomes, projects]),
    Layer.provide(Digest.layerWebCrypto),
    Layer.provide(postgres({ url: config.databaseUrl })),
    Layer.provide(SecureRandom.layerWebCrypto),
    Layer.provide(NodeHttpServer.layer(() => createServer(), { port: config.port })),
  )
  return yield* Layer.launch(appLayer).pipe(
    Effect.provideService(References.MinimumLogLevel, config.logLevel),
  )
})

NodeRuntime.runMain(
  program.pipe(
    Effect.provide([ConfigProvider.layer(ConfigProvider.fromEnv()), NodeFileSystem.layer]),
  ),
)
