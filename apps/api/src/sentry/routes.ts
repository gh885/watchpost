import { Layer } from "effect"
import { HttpApiBuilder, HttpApiMiddleware } from "effect/http-api"

import { sentryApi } from "./api.ts"
import { sentryArtifactsHandlers } from "./artifacts.ts"
import { sentryReleasesHandlers } from "./releases.ts"

export const sentryRoutes = HttpApiBuilder.layer(sentryApi).pipe(
  Layer.provide([sentryArtifactsHandlers, sentryReleasesHandlers]),
  Layer.provide(HttpApiMiddleware.layerProblemDetails({ includeDetails: false })),
)
