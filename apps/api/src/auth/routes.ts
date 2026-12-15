import { InvalidError } from "@watchpost/failure"
import { Identity } from "@watchpost/identity/service"
import { Effect, Layer } from "effect"
import {
  HttpRouter,
  HttpServerRequest,
  HttpServerRespondable,
  HttpServerResponse,
} from "effect/http"

export const authRoutes = Layer.unwrap(
  Effect.gen(function* () {
    const identity = yield* Identity
    return HttpRouter.add(
      "*",
      "/api/auth/*",
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest
        const web = yield* HttpServerRequest.toWeb(request).pipe(
          Effect.mapError(() => new InvalidError({ reason: "UnreadableRequest" })),
        )
        const response = yield* identity.handler(web)
        return HttpServerResponse.fromWeb(response)
      }).pipe(Effect.catch((problem) => HttpServerRespondable.toResponse(problem))),
    )
  }),
)
