import { Identity } from "@watchpost/identity"
import { Effect, Layer } from "effect"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"

export const authRoutes = Layer.unwrap(
  Effect.gen(function* () {
    const identity = yield* Identity
    return HttpRouter.add(
      "*",
      "/api/auth/*",
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest
        const web = yield* HttpServerRequest.toWeb(request).pipe(Effect.orDie)
        const response = yield* identity.handler(web).pipe(Effect.orDie)
        return HttpServerResponse.fromWeb(response)
      }),
    )
  }),
)
