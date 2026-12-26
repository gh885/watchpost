import { InvalidError } from "@watchpost/failure"
import { Identity } from "@watchpost/identity/service"
import { Effect, Layer, Option } from "effect"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"

import { toResponse } from "../http/route.ts"
import { captureAuthAudit, recordAuthAudit } from "./audit.ts"

export const authRoutes = Layer.unwrap(
  Effect.gen(function* () {
    const identity = yield* Identity
    return HttpRouter.add(
      "*",
      "/api/auth/*",
      toResponse(
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest
          const web = yield* HttpServerRequest.toWeb(request).pipe(
            Effect.mapError(() => new InvalidError({ reason: "UnreadableRequest" })),
          )
          const captured = yield* captureAuthAudit(identity, web)
          const response = yield* identity.handler(web)
          if (Option.isSome(captured)) {
            yield* recordAuthAudit(captured.value, response).pipe(
              Effect.catchCause((cause) => Effect.logError("审计日志写入失败", cause)),
            )
          }
          return HttpServerResponse.fromWeb(response)
        }),
      ),
    )
  }),
)
