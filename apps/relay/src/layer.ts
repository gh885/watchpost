import { ingestItemQueueLayer, ingestQueueLayer, outcomeStoreLayer } from "@watchpost/inbox/db"
import { cronMonitorStoreLayer } from "@watchpost/monitors/db"
import { projectStoreLayer } from "@watchpost/projects/db"
import { problemErrorReporter } from "@watchpost/runtime/reporting"
import {
  httpMetricsMiddleware,
  httpServeOptions,
  requestIdMiddleware,
  webCryptoLayer,
} from "@watchpost/runtime/runtime"
import { Effect, Layer } from "effect"
import { HttpMiddleware, HttpRouter, HttpServerRequest } from "effect/http"

import { apiRoutes } from "./api.ts"
import { cachedProjectAuthLayer } from "./auth-cache.ts"
import { bufferedOutcomeStoreLayer } from "./outcome-buffer.ts"

export type RelayServerOptions = Pick<
  Parameters<typeof httpServeOptions>[0],
  "disableListenLog" | "disableLogger"
> & {
  readonly maxBodyBytes: bigint
}

export interface RelayStoresOptions {
  readonly outcomeFlushMilliseconds: number
  readonly authCacheTtlSeconds: number
}

export const relayStoresLayer = (options: RelayStoresOptions) =>
  Layer.provideMerge(
    Layer.mergeAll(
      ingestQueueLayer,
      ingestItemQueueLayer,
      bufferedOutcomeStoreLayer(options.outcomeFlushMilliseconds).pipe(
        Layer.provide(outcomeStoreLayer),
      ),
      cachedProjectAuthLayer(options.authCacheTtlSeconds).pipe(Layer.provide(projectStoreLayer)),
      cronMonitorStoreLayer,
    ),
    webCryptoLayer,
  )

export const relayServerLayer = (options: RelayServerOptions) =>
  HttpRouter.serve(
    apiRoutes,
    httpServeOptions({
      ...options,
      middleware: (app) =>
        app.pipe(
          requestIdMiddleware,
          HttpMiddleware.decompression(),
          HttpMiddleware.cors({
            exposedHeaders: ["x-sentry-rate-limits", "retry-after", "x-request-id"],
          }),
          Effect.provideService(HttpServerRequest.MaxBodySize, options.maxBodyBytes),
          httpMetricsMiddleware,
          HttpMiddleware.tracer,
        ),
    }),
  ).pipe(Layer.provide(problemErrorReporter))
