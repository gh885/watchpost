import { createServer } from "node:http"

import { NodeHttpServer } from "@effect/platform-node"
import { alertStoreLayer, notificationOutboxLayer } from "@watchpost/alerts/db"
import { artifactStoreLayer } from "@watchpost/artifacts/db"
import { eventStoreLayer } from "@watchpost/eventstore/db"
import { events } from "@watchpost/eventstore/db/schema"
import { DeniedError } from "@watchpost/failure"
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
import { live as postgres } from "@watchpost/postgres"
import { projectKeyStoreLayer, projectStoreLayer } from "@watchpost/projects/db"
import { releaseStoreLayer } from "@watchpost/releases/db"
import { problemErrorReporter as reporting } from "@watchpost/runtime/reporting"
import {
  GRACEFUL_SHUTDOWN_TIMEOUT,
  httpServeOptions,
  observabilityLayer,
  requestIdMiddleware,
  webCryptoLayer,
} from "@watchpost/runtime/runtime"
import { traceStoreLayer } from "@watchpost/traces/db"
import { Effect, Layer, Option, type Redacted } from "effect"
import { HttpMiddleware, HttpRouter, HttpServerRequest, HttpServerRespondable } from "effect/http"
import { NetAddress } from "effect/net"

import { WebhookPolicy } from "./alerts/handler.ts"
import { apiRoutes } from "./api.ts"
import { artifactRoutes } from "./artifacts/routes.ts"
import { authorization } from "./auth/authorization.ts"
import { authRoutes } from "./auth/routes.ts"
import type { apiConfig } from "./config/env.ts"
import { authProviders, eventRetention } from "./config/handler.ts"
import { PageSize } from "./http/pagination.ts"
import { releaseCliRoutes } from "./releases/routes.ts"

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

const isTrustedProxy = (address: NetAddress.IpAddress) =>
  NetAddress.isLoopback(address) ||
  (NetAddress.isIpv4Address(address)
    ? NetAddress.isPrivate(address)
    : NetAddress.isUniqueLocal(address))

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])
const ALLOWED_FETCH_SITES = new Set(["same-origin", "same-site", "none"])

const originOf = (value: string): string | null => {
  try {
    return new URL(value).origin
  } catch {
    return null
  }
}

const csrfGuard = (allowedOrigins: ReadonlySet<string>) =>
  HttpMiddleware.make((app) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest
      if (
        SAFE_METHODS.has(request.method) ||
        request.url.startsWith("/api/auth/") ||
        request.headers.authorization !== undefined ||
        request.headers.cookie === undefined
      ) {
        return yield* app
      }
      const fetchSite = request.headers["sec-fetch-site"]
      if (fetchSite !== undefined && !ALLOWED_FETCH_SITES.has(fetchSite)) {
        return yield* HttpServerRespondable.toResponse(
          new DeniedError({ detail: "跨站请求已被拒绝" }),
        )
      }
      const origin = request.headers.origin
      if (origin !== undefined) {
        if (!allowedOrigins.has(origin)) {
          return yield* HttpServerRespondable.toResponse(
            new DeniedError({ detail: "请求来源未受信任" }),
          )
        }
        return yield* app
      }
      const referer = request.headers.referer
      if (referer !== undefined) {
        const refererOrigin = originOf(referer)
        if (refererOrigin === null || !allowedOrigins.has(refererOrigin)) {
          return yield* HttpServerRespondable.toResponse(
            new DeniedError({ detail: "请求来源未受信任" }),
          )
        }
      }
      return yield* app
    }),
  )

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
      outcomeStoreLayer,
      alertStoreLayer,
      releaseStoreLayer,
      notificationOutboxLayer,
      eventStoreLayer,
      traceStoreLayer,
      actionLogLayer,
      issueStoreLayer(events),
    ),
    webCryptoLayer,
  )

export const apiServerLayer = (options: ApiServerOptions) => {
  const allowedOrigins = new Set<string>(options.authTrustedOrigins)
  for (const url of [options.authBaseUrl, options.authConsoleUrl]) {
    const parsed = originOf(url)
    if (parsed !== null) allowedOrigins.add(parsed)
  }
  return HttpRouter.serve(
    Layer.mergeAll(
      apiRoutes({ exposeDocs: options.exposeDocs ?? true }),
      authRoutes,
      artifactRoutes,
      releaseCliRoutes,
    ),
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
