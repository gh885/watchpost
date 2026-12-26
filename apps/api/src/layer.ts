import { createServer } from "node:http"

import { NodeHttpServer } from "@effect/platform-node"
import { alertStoreLayer, notificationOutboxLayer } from "@watchpost/alerts/db"
import { artifactStoreLayer } from "@watchpost/artifacts/db"
import { auditLogLayer } from "@watchpost/audit/db"
import {
  attachmentStoreLayer,
  eventStoreLayer,
  userFeedbackStoreLayer,
} from "@watchpost/eventstore/db"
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
import { actionLogLayer, issueStoreLayer } from "@watchpost/issues/db"
import {
  cronMonitorStoreLayer,
  monitorNotificationOutboxLayer,
  uptimeMonitorStoreLayer,
} from "@watchpost/monitors/db"
import { live as postgres } from "@watchpost/postgres"
import { projectKeyStoreLayer, projectStoreLayer } from "@watchpost/projects/db"
import { releaseStoreLayer } from "@watchpost/releases/db"
import { problemErrorReporter as reporting } from "@watchpost/runtime/reporting"
import {
  GRACEFUL_SHUTDOWN_TIMEOUT,
  httpMetricsMiddleware,
  httpServeOptions,
  observabilityLayer,
  requestIdMiddleware,
  webCryptoLayer,
} from "@watchpost/runtime/runtime"
import { traceStoreLayer } from "@watchpost/traces/db"
import { Effect, Layer, Option, type Redacted } from "effect"
import { HttpMiddleware, HttpRouter } from "effect/http"

import { WebhookPolicy } from "./alerts/handler.ts"
import { apiRoutes } from "./api.ts"
import { authorization } from "./auth/authorization.ts"
import { allowedOriginsOf, csrfGuard, isTrustedProxy } from "./auth/csrf.ts"
import { authRoutes } from "./auth/routes.ts"
import type { apiConfig } from "./config/env.ts"
import { authProviders, eventRetention } from "./config/handler.ts"
import { PageSize } from "./http/pagination.ts"
import { sentryAuthorization } from "./sentry/authorization.ts"
import { sentryRoutes } from "./sentry/routes.ts"

export type ApiConfig = Effect.Success<typeof apiConfig>

export interface ApiStoresOptions {
  readonly ingestUrl: string
  readonly artifactsRetentionDays: number
}

export interface ApiServerOptions {
  readonly authSecret: Redacted.Redacted
  readonly authBaseUrl: string
  readonly authConsoleUrl: string
  readonly authTrustedOrigins: readonly string[]
  readonly authAllowSignup?: boolean
  readonly authSocialProviders?: ApiConfig["authSocialProviders"]
  readonly exposeDocs?: boolean
  readonly allowPrivateWebhookTargets?: boolean
  readonly pageSize: number
  readonly eventRetentionDays: number
  readonly disableListenLog?: boolean
  readonly disableLogger?: boolean
}

export const apiStoresLayer = (options: ApiStoresOptions) =>
  Layer.provideMerge(
    Layer.mergeAll(
      tokenStoreLayer,
      userTokenStoreLayer,
      membershipStoreLayer,
      organizationStoreLayer,
      projectStoreLayer,
      projectKeyStoreLayer({ ingestUrl: options.ingestUrl }),
      artifactStoreLayer({ retentionDays: options.artifactsRetentionDays }),
      auditLogLayer,
      outcomeStoreLayer,
      alertStoreLayer,
      releaseStoreLayer,
      notificationOutboxLayer,
      cronMonitorStoreLayer,
      uptimeMonitorStoreLayer,
      monitorNotificationOutboxLayer,
      eventStoreLayer,
      attachmentStoreLayer,
      userFeedbackStoreLayer,
      traceStoreLayer,
      actionLogLayer,
      issueStoreLayer(events),
    ),
    webCryptoLayer,
  )

export const apiServerLayer = (options: ApiServerOptions) => {
  const allowedOrigins = allowedOriginsOf(options.authTrustedOrigins, [
    options.authBaseUrl,
    options.authConsoleUrl,
  ])
  return HttpRouter.serve(
    Layer.mergeAll(apiRoutes({ exposeDocs: options.exposeDocs ?? true }), authRoutes, sentryRoutes),
    httpServeOptions({
      ...options,
      middleware: (app) =>
        app.pipe(
          requestIdMiddleware,
          csrfGuard(allowedOrigins),
          HttpMiddleware.xForwardedHeaders({ trustedProxies: isTrustedProxy }),
          HttpMiddleware.cors({
            allowedOrigins: [...options.authTrustedOrigins],
            exposedHeaders: ["x-request-id"],
            credentials: true,
          }),
          httpMetricsMiddleware,
          HttpMiddleware.tracer,
        ),
    }),
  ).pipe(
    Layer.provide([
      reporting,
      Layer.succeed(PageSize, options.pageSize),
      Layer.succeed(WebhookPolicy, {
        allowPrivateTargets: options.allowPrivateWebhookTargets ?? false,
      }),
      authProviders(configuredProviders(Option.fromUndefinedOr(options.authSocialProviders))),
      eventRetention(options.eventRetentionDays),
      authorization,
      sentryAuthorization,
    ]),
    Layer.provide(
      identityLayer({
        secret: options.authSecret,
        baseUrl: options.authBaseUrl,
        consoleUrl: options.authConsoleUrl,
        allowSignup: options.authAllowSignup ?? true,
        ...(options.authSocialProviders !== undefined
          ? { socialProviders: options.authSocialProviders }
          : {}),
        trustedOrigins: options.authTrustedOrigins,
      }),
    ),
  )
}

export const appLayer = (config: ApiConfig) =>
  apiServerLayer({
    authSecret: config.authSecret,
    authBaseUrl: config.authBaseUrl,
    authConsoleUrl: config.authConsoleUrl,
    authTrustedOrigins: config.authTrustedOrigins,
    authAllowSignup: config.authAllowSignup,
    authSocialProviders: config.authSocialProviders,
    exposeDocs: config.exposeDocs,
    allowPrivateWebhookTargets: config.allowPrivateWebhookTargets,
    pageSize: config.pageSize,
    eventRetentionDays: config.eventRetentionDays,
  }).pipe(
    Layer.provide(
      apiStoresLayer({
        ingestUrl: config.ingestUrl,
        artifactsRetentionDays: config.artifactsRetentionDays,
      }),
    ),
    Layer.provide([
      passwordResetNotifier(
        Effect.fn("identity.passwordReset")(function* ({ email }) {
          yield* Effect.logInfo("password reset requested", { email })
        }),
      ),
      postgres({ url: config.databaseUrl, maxConnections: config.dbMaxConnections }),
      NodeHttpServer.layer(() => createServer(), {
        port: config.port,
        gracefulShutdownTimeout: GRACEFUL_SHUTDOWN_TIMEOUT,
      }),
      observabilityLayer("watchpost-api"),
    ]),
  )
