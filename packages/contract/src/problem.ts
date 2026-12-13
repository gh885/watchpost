import { type ClientFailure, PROBLEM_BASE_URL } from "@watchpost/model"
import { Schema } from "effect"
import { HttpApiError } from "effect/http-api"

export type Problem = ClientFailure

const problemType = (slug: string) => `${PROBLEM_BASE_URL}/${slug}`

export class PayloadTooLarge extends HttpApiError.Problem<PayloadTooLarge>()(
  "PayloadTooLarge",
  { type: problemType("payload-too-large"), status: 413, title: "Payload Too Large" },
  { limit: Schema.Int },
) {}

export class RateLimited extends HttpApiError.Problem<RateLimited>()(
  "RateLimited",
  { type: problemType("rate-limited"), status: 429, title: "Rate Limited" },
  { limit: Schema.Int, retry_after: Schema.Int },
) {}

export class InvalidEnvelope extends HttpApiError.Problem<InvalidEnvelope>()(
  "InvalidEnvelope",
  { type: problemType("envelope-invalid"), status: 400, title: "Invalid Envelope" },
  { code: Schema.String, offset: Schema.Int },
) {}

export class InvalidPayload extends HttpApiError.Problem<InvalidPayload>()(
  "InvalidPayload",
  { type: problemType("payload-invalid"), status: 400, title: "Invalid Payload" },
  { reason: Schema.String },
) {}

export class UnsupportedProtocolVersion extends HttpApiError.Problem<UnsupportedProtocolVersion>()(
  "UnsupportedProtocolVersion",
  {
    type: problemType("unsupported-protocol-version"),
    status: 400,
    title: "Unsupported Protocol Version",
  },
  { version: Schema.String },
) {}
