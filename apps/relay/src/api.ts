import {
  healthGroup,
  InvalidEnvelope,
  InvalidPayload,
  PayloadTooLarge,
  RateLimited,
  UnsupportedProtocolVersion,
} from "@watchpost/contract"
import {
  CorruptError,
  DefectError,
  DeniedError,
  InvalidError,
  NotFoundError,
  TimeoutError,
  TooLargeError,
  UnauthenticatedError,
  UnavailableError,
} from "@watchpost/failure"
import { databaseHealth } from "@watchpost/runtime/health"
import { ProjectIdSchema } from "@watchpost/wire"
import { Layer, Schema } from "effect"
import {
  HttpApi,
  HttpApiBuilder,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiMiddleware,
} from "effect/http-api"

import { CronPingPayloadSchema, CronPingResponseSchema, handleCronPing } from "./crons/handler.ts"
import { handleEnvelope } from "./envelope/handler.ts"

export const EnvelopeAckSchema = Schema.Struct({ id: Schema.NullOr(Schema.String) })

const api = HttpApi.make("relay")
  .add(healthGroup)
  .add(
    HttpApiGroup.make("envelope")
      .add(
        HttpApiEndpoint.post("envelope", "/api/:projectId/envelope/", {
          params: Schema.Struct({ projectId: ProjectIdSchema }),
          success: EnvelopeAckSchema,
          error: [
            UnauthenticatedError,
            DeniedError,
            TimeoutError,
            DefectError,
            InvalidError,
            UnsupportedProtocolVersion,
            InvalidEnvelope,
            InvalidPayload,
            TooLargeError,
            RateLimited,
            CorruptError,
            NotFoundError,
            PayloadTooLarge,
            UnavailableError,
          ],
        }),
      )
      .add(
        HttpApiEndpoint.post("cronPing", "/api/:projectId/crons/:slug/checkin", {
          params: Schema.Struct({ projectId: ProjectIdSchema, slug: Schema.String }),
          payload: CronPingPayloadSchema,
          success: CronPingResponseSchema,
          error: [
            UnauthenticatedError,
            DeniedError,
            InvalidError,
            UnsupportedProtocolVersion,
            NotFoundError,
            CorruptError,
            UnavailableError,
          ],
        }),
      ),
  )
  .middleware(HttpApiMiddleware.ProblemDetails)

export const apiRoutes = HttpApiBuilder.layer(api).pipe(
  Layer.provide([
    HttpApiBuilder.group(api, "health", (handlers) => handlers.handleAll(databaseHealth)),
    HttpApiBuilder.group(api, "envelope", (handlers) =>
      handlers.handleRaw("envelope", handleEnvelope).handle("cronPing", handleCronPing),
    ),
  ]),
  Layer.provide(HttpApiMiddleware.layerProblemDetails()),
)
