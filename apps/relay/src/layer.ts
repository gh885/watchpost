import { ingestQueueLayer, outcomeStoreLayer } from "@watchpost/inbox/db"
import { projectStoreLayer } from "@watchpost/projects/db"
import { problemErrorReporter } from "@watchpost/runtime/reporting"
import { Layer } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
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
  Layer.mergeAll(Digest.layerWebCrypto, SecureRandom.layerWebCrypto),
)

export const relayServerLayer = (options: RelayServerOptions) =>
  HttpRouter.serve(apiRoutes, {
    middleware: buildMiddleware(options.maxBodyBytes),
    ...(options.disableListenLog !== undefined
      ? { disableListenLog: options.disableListenLog }
      : {}),
    ...(options.disableLogger !== undefined ? { disableLogger: options.disableLogger } : {}),
  }).pipe(Layer.provide(problemErrorReporter))
