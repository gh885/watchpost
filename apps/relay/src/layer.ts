import { attachmentStoreLayer, userFeedbackStoreLayer } from "@watchpost/eventstore/db"
import { ingestQueueLayer, outcomeStoreLayer } from "@watchpost/inbox/db"
import { cronMonitorStoreLayer } from "@watchpost/monitors/db"
import { projectStoreLayer } from "@watchpost/projects/db"
import { problemErrorReporter } from "@watchpost/runtime/reporting"
import { httpServeOptions, requestIdMiddleware, webCryptoLayer } from "@watchpost/runtime/runtime"
import { Effect, Layer } from "effect"
import { HttpMiddleware, HttpRouter, HttpServerRequest } from "effect/http"

import { apiRoutes } from "./api.ts"

export interface RelayServerOptions {
  readonly maxBodyBytes: bigint
  readonly disableListenLog?: boolean
  readonly disableLogger?: boolean
}

export const relayStoresLayer = Layer.provideMerge(
  Layer.mergeAll(
    ingestQueueLayer,
    outcomeStoreLayer,
    projectStoreLayer,
    attachmentStoreLayer,
    userFeedbackStoreLayer,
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
        ),
    }),
  ).pipe(Layer.provide(problemErrorReporter))
