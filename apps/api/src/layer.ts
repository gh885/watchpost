import { createServer } from "node:http"

import { NodeHttpServer } from "@effect/platform-node"
import { alertStoreLayer, notificationOutboxLayer } from "@watchpost/alerts/db"
import { artifactStoreLayer } from "@watchpost/artifacts/db"
import { eventStoreLayer } from "@watchpost/eventstore/db"
import { events } from "@watchpost/eventstore/db/schema"
import {
  configuredProviders,
  identityLayer,
  membershipStoreLayer,
  organizationStoreLayer,
  tokenStoreLayer,
  userTokenStoreLayer,
} from "@watchpost/identity/db"
import { passwordResetNotifier } from "@watchpost/identity/service"
import { outcomeStoreLayer } from "@watchpost/inbox/db"
import { issueStoreLayer } from "@watchpost/issues/db"
import { live as postgres } from "@watchpost/postgres"
import { projectKeyStoreLayer, projectStoreLayer } from "@watchpost/projects/db"
import { releaseStoreLayer } from "@watchpost/releases/db"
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
import { releaseCliRoutes } from "./releases/routes.ts"

export type ApiConfig = Effect.Success<typeof apiConfig>

const tracing = OtlpTracer.layerFromConfig({ resource: { serviceName: "watchpost-api" } }).pipe(
  Layer.provide(OtlpSerialization.layerJson),
  Layer.provide(FetchHttpClient.layer),
)

export const appLayer = (config: ApiConfig) =>
  HttpRouter.serve(Layer.mergeAll(apiRoutes, authRoutes, artifactRoutes, releaseCliRoutes), {
    middleware: (app) =>
      app.pipe(
        HttpMiddleware.cors({
          allowedOrigins: [...config.authTrustedOrigins],
          credentials: true,
        }),
      ),
  }).pipe(
    Layer.provide([
      reporting,
      pageSize(config.pageSize),
      authProviders(configuredProviders(Option.fromUndefinedOr(config.authSocialProviders))),
      eventRetention(config.eventRetentionDays),
      authorization,
    ]),
    Layer.provide([
      identityLayer({
        secret: config.authSecret,
        baseUrl: config.authBaseUrl,
        consoleUrl: config.authConsoleUrl,
        socialProviders: config.authSocialProviders,
        trustedOrigins: config.authTrustedOrigins,
      }),
      tokenStoreLayer,
      userTokenStoreLayer,
      membershipStoreLayer,
      organizationStoreLayer,
      projectStoreLayer,
      projectKeyStoreLayer({ ingestUrl: config.ingestUrl }),
      artifactStoreLayer({ retentionDays: config.artifactsRetentionDays }),
      outcomeStoreLayer,
      alertStoreLayer,
      releaseStoreLayer,
      notificationOutboxLayer,
      eventStoreLayer,
      issueStoreLayer(events),
    ]),
    Layer.provide([
      passwordResetNotifier(
        Effect.fn("identity.passwordReset")(function* ({ email, url }) {
          yield* Effect.logInfo("password reset link", { email, url })
        }),
      ),
      Digest.layerWebCrypto,
      SecureRandom.layerWebCrypto,
      postgres({ url: config.databaseUrl }),
      NodeHttpServer.layer(() => createServer(), { port: config.port }),
      tracing,
    ]),
  )
