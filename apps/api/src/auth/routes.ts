import { InvalidError } from "@watchpost/failure"
import { Identity } from "@watchpost/identity/db"
import { Cause, Effect, Layer, Option } from "effect"
import {
  HttpRouter,
  HttpServerRequest,
  HttpServerRespondable,
  HttpServerResponse,
} from "effect/http"

import { captureAuthAudit, recordAuthAudit } from "../audit/auth.ts"

const toResponse = <E, R>(effect: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
  effect.pipe(
    Effect.catch((error) =>
      HttpServerRespondable.isRespondable(error)
        ? HttpServerRespondable.toResponse(error)
        : Effect.die(error),
    ),
  )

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
              Effect.catchCauseIf(
                (cause) => !Cause.hasInterrupts(cause),
                (cause) => Effect.logError("审计日志写入失败", cause),
              ),
            )
          }
          return HttpServerResponse.fromWeb(response)
        }),
      ),
    )
  }),
)
