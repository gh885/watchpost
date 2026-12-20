import { ingestQueueLayer, outcomeStoreLayer } from "@watchpost/inbox/db"
import { projectStoreLayer } from "@watchpost/projects/db"
import { problemErrorReporter } from "@watchpost/runtime/reporting"
import { httpServeOptions, webCryptoLayer } from "@watchpost/runtime/runtime"
import { Layer } from "effect"
import { HttpRouter } from "effect/http"

import { apiRoutes } from "./api.ts"
import { buildMiddleware } from "./http/middleware.ts"

export interface RelayServerOptions {
  readonly maxBodyBytes: bigint
  readonly disableListenLog?: boolean
  readonly disableLogger?: boolean
}

export const relayStoresLayer = Layer.provideMerge(
  Layer.mergeAll(ingestQueueLayer, outcomeStoreLayer, projectStoreLayer),
  webCryptoLayer,
)

export const relayServerLayer = (options: RelayServerOptions) =>
  HttpRouter.serve(
    apiRoutes,
    httpServeOptions({
      ...options,
      middleware: buildMiddleware(options.maxBodyBytes),
    }),
  ).pipe(Layer.provide(problemErrorReporter))
