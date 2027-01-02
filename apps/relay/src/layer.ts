import { IngestQueue, IngestItemQueue, OutcomeStore } from "@watchpost/inbox/db"
import { CronMonitorStore } from "@watchpost/monitors/db"
import { ProjectStore } from "@watchpost/projects/db"
import { problemErrorReporter } from "@watchpost/runtime/reporting"
import {
  type HttpLogOptions,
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
import { QuotaGate } from "./quota-gate.ts"

export type RelayServerOptions = HttpLogOptions & {
  readonly maxBodyBytes: bigint
}

export interface RelayStoresOptions {
  readonly outcomeFlushMilliseconds: number
  readonly authCacheTtlSeconds: number
}

export const relayStoresLayer = (options: RelayStoresOptions) =>
  Layer.provideMerge(
    Layer.mergeAll(
      IngestQueue.layer,
      IngestItemQueue.layer,
      bufferedOutcomeStoreLayer(options.outcomeFlushMilliseconds).pipe(
        Layer.provide(OutcomeStore.layer),
      ),
      cachedProjectAuthLayer(options.authCacheTtlSeconds).pipe(Layer.provide(ProjectStore.layer)),
      CronMonitorStore.layer,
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
  ).pipe(Layer.provide([problemErrorReporter, QuotaGate.layer]))
