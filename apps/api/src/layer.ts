import { createServer } from "node:http"

import { NodeHttpServer } from "@effect/platform-node"
import { outbox as alertOutbox } from "@watchpost/alerts"
import { postgres as alerts } from "@watchpost/alerts/postgres"
import { postgres as artifacts } from "@watchpost/artifacts/postgres"
import { events as eventTable, postgres as eventStorePostgres } from "@watchpost/eventstore"
import {
  configuredProviders,
  live as identity,
  membershipStore,
  organizationStore,
  passwordResetNotifier,
  tokenStore,
  userTokenStore,
} from "@watchpost/identity"
import { postgres as outcomes } from "@watchpost/inbox/postgres/outcomes"
import { postgres as issueStorePostgres } from "@watchpost/issues"
import { live as postgres } from "@watchpost/postgres"
import { postgres as projects } from "@watchpost/projects/postgres"
import { keys as projectKeysStore } from "@watchpost/projects/postgres/keys"
import { postgres as releases } from "@watchpost/releases/postgres"
import { Effect, Layer, Option } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { FetchHttpClient, HttpMiddleware, HttpRouter } from "effect/http"
import { OtlpSerialization, OtlpTracer } from "effect/observability"

import { apiRoutes } from "./api.ts"
import { artifactRoutes } from "./artifacts/routes.ts"
import { authorization } from "./auth/authorization.ts"
import { authRoutes } from "./auth/routes.ts"
import type { apiConfig } from "./config/env.ts"
import { authProviders, eventRetention } from "./config/handler.ts"
import { pageSize } from "./http/pagination.ts"
import { reporting } from "./http/reporting.ts"

type ApiConfig = Effect.Success<typeof apiConfig>

const tracing = OtlpTracer.layerFromConfig({ resource: { serviceName: "watchpost-api" } }).pipe(
  Layer.provide(OtlpSerialization.layerJson),
  Layer.provide(FetchHttpClient.layer),
)

export const appLayer = (config: ApiConfig) =>
  HttpRouter.serve(Layer.mergeAll(apiRoutes, authRoutes, artifactRoutes), {
    middleware: (app) =>
      app.pipe(
        HttpMiddleware.cors({
          allowedOrigins: [...config.authTrustedOrigins],
          credentials: true,
        }),
      ),
  })
    .pipe(
      Layer.provide(reporting),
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
        }),
      ),
      Layer.provide(
        passwordResetNotifier(
          Effect.fn("identity.passwordReset")(function* ({ email, url }) {
            yield* Effect.logInfo("password reset link", { email, url })
          }),
        ),
      ),
      Layer.provide(tokenStore),
      Layer.provide(userTokenStore),
      Layer.provide(membershipStore),
      Layer.provide(organizationStore),
      Layer.provide(projects),
      Layer.provide(projectKeysStore({ ingestUrl: config.ingestUrl })),
      Layer.provide(artifacts({ retentionDays: config.artifactsRetentionDays })),
      Layer.provide(Digest.layerWebCrypto),
      Layer.provide(SecureRandom.layerWebCrypto),
      Layer.provide(outcomes),
      Layer.provide([alerts, releases, alertOutbox, eventStorePostgres]),
    )
    .pipe(
      Layer.provide(issueStorePostgres(eventTable)),
      Layer.provide(postgres({ url: config.databaseUrl })),
      Layer.provide(NodeHttpServer.layer(() => createServer(), { port: config.port })),
      Layer.provide(tracing),
    )
