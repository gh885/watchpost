import {
  CorruptData,
  Forbidden,
  GatewayTimeout,
  InternalError,
  InvalidEnvelope,
  InvalidPayload,
  InvalidRequest,
  NotFound,
  PayloadTooLarge,
  RateLimited,
  RequestTooLarge,
  ServiceUnavailable,
  Unauthenticated,
  UnsupportedProtocolVersion,
} from "@watchpost/contract"
import { ProjectIdSchema } from "@watchpost/projects/model"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

const params = Schema.Struct({ projectId: ProjectIdSchema })

export type EnvelopeParams = typeof params.Type

export const envelopeGroup = HttpApiGroup.make("envelope").add(
  HttpApiEndpoint.post("envelope", "/api/:projectId/envelope/", {
    params,
    success: Schema.Struct({ id: Schema.NullOr(Schema.String) }),
    error: [
      Unauthenticated,
      Forbidden,
      GatewayTimeout,
      InternalError,
      GatewayTimeout,
      InvalidRequest,
      UnsupportedProtocolVersion,
      InternalError,
      InvalidEnvelope,
      InvalidPayload,
      RequestTooLarge,
      RateLimited,
      CorruptData,
      NotFound,
      PayloadTooLarge,
      ServiceUnavailable,
    ],
  }),
)
