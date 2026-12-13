import { createServer } from "node:http"
import { ConfigProvider, Effect, Layer, Option, References } from "effect"
import { HttpMiddleware, HttpRouter } from "effect/http"
import { NodeFileSystem, NodeHttpServer, NodeRuntime } from "@effect/platform-node"
import { outbox as alertOutbox } from "@watchpost/alerts"
import { postgres as alerts } from "@watchpost/alerts/postgres"
import { events as eventTable, postgres as eventStorePostgres } from "@watchpost/eventstore"
import {
  configuredProviders,
  live as identity,
  membershipStore,
  tokenStore,
  userTokenStore,
} from "@watchpost/identity"
import { postgres as issueStorePostgres } from "@watchpost/issues"
import { postgres as outcomes } from "@watchpost/inbox/postgres/outcomes"
import { live as postgres } from "@watchpost/postgres"
import { keys as projectKeysStore } from "@watchpost/projects/postgres/keys"
import { postgres as projects } from "@watchpost/projects/postgres"
import { Digest, SecureRandom } from "effect/crypto"
import { apiRoutes } from "./api.ts"
import { authProviders, eventRetention } from "./auth-providers.ts"
import { authRoutes } from "./auth-routes.ts"
import { authorization } from "./authorization.ts"
import { apiConfig } from "./config.ts"
import { pageSize } from "./pagination.ts"

const program = Effect.gen(function* () {
  const config = yield* apiConfig
  const context = yield* Effect.context()

  const routes = Layer.merge(apiRoutes, authRoutes)
  const appLayer = HttpRouter.serve(routes, {
    middleware: (app) =>
      app.pipe(
        HttpMiddleware.cors({
          allowedOrigins: [...config.authTrustedOrigins],
          credentials: true,
        }),
      ),
  }).pipe(
    Layer.provide(pageSize(config.pageSize)),
    Layer.provide(
      authProviders(configuredProviders(Option.fromUndefinedOr(config.authSocialProviders))),
    ),
    Layer.provide(eventRetention(config.eventRetentionDays)),
    Layer.provide(authorization),
    Layer.provide(
      identity({
        secret: config.authSecret,
        baseUrl: config.authBaseUrl,
        consoleUrl: config.authConsoleUrl,
        socialProviders: config.authSocialProviders,
        trustedOrigins: config.authTrustedOrigins,
        notifyPasswordReset: ({ email, url }) => {
          Effect.runForkWith(context)(Effect.logInfo("password reset link", { email, url }))
        },
      }),
    ),
    Layer.provide(tokenStore),
    Layer.provide(userTokenStore),
    Layer.provide(membershipStore),
    Layer.provide(projects),
    Layer.provide(projectKeysStore({ ingestUrl: config.ingestUrl })),
    Layer.provide(Digest.layerWebCrypto),
    Layer.provide(SecureRandom.layerWebCrypto),
    Layer.provide(outcomes),
    Layer.provide(alerts),
    Layer.provide(alertOutbox),
    Layer.provide(eventStorePostgres),
    Layer.provide(issueStorePostgres(eventTable)),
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
