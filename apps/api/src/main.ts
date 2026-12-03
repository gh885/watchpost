import { createServer } from "node:http"
import { ConfigProvider, Effect, Layer, References } from "effect"
import { HttpMiddleware, HttpRouter } from "effect/http"
import { NodeFileSystem, NodeHttpServer, NodeRuntime } from "@effect/platform-node"
import { postgres as eventStorePostgres } from "@watchpost/eventstore"
import { postgres as issueStorePostgres } from "@watchpost/issues"
import { live as postgres } from "@watchpost/postgres"
import { postgres as projects } from "@watchpost/projects/postgres"
import { Digest } from "effect/crypto"
import { authorization } from "./authorization.ts"
import { apiConfig } from "./config.ts"
import { apiRoutes } from "./api.ts"
import { pageSize } from "./pagination.ts"

const program = Effect.gen(function* () {
  const config = yield* apiConfig

  const appLayer = HttpRouter.serve(apiRoutes, {
    middleware: (app) => app.pipe(HttpMiddleware.cors()),
  }).pipe(
    Layer.provide(pageSize(config.pageSize)),
    Layer.provide(authorization),
    Layer.provide(projects),
    Layer.provide(Digest.layerWebCrypto),
    Layer.provide(eventStorePostgres),
    Layer.provide(issueStorePostgres),
    Layer.provide(postgres({ url: config.databaseUrl })),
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
