import { healthGroup } from "@watchpost/contract"
import { Effect, Layer } from "effect"
import { HttpApi, HttpApiBuilder, HttpApiMiddleware } from "effect/http-api"

import { envelopeGroup } from "./envelope/api.ts"
import { handleEnvelope } from "./envelope/handler.ts"

const api = HttpApi.make("relay")
  .add(healthGroup)
  .add(envelopeGroup)
  .middleware(HttpApiMiddleware.ProblemDetails)

const healthHandlers = HttpApiBuilder.group(api, "health", (handlers) =>
  handlers.handle("health", () => Effect.succeed({ ok: true })),
)

const envelopeHandlers = HttpApiBuilder.group(api, "envelope", (handlers) =>
  handlers.handleRaw("envelope", handleEnvelope),
)

export const apiRoutes = HttpApiBuilder.layer(api).pipe(
  Layer.provide([healthHandlers, envelopeHandlers]),
  Layer.provide(HttpApiMiddleware.layerProblemDetails()),
)
