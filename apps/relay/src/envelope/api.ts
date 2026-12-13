import {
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
