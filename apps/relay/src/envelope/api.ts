import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { MissingAuth, UnsupportedProtocolVersion } from "./auth.ts";
import { InvalidEnvelope, RequestBodyTooLarge, RequestBodyUnreadable } from "./body.ts";
import { UnreadablePayload } from "./payload.ts";

const params = Schema.Struct({ projectId: Schema.String });

export type EnvelopeParams = typeof params.Type;

export const envelopeGroup = HttpApiGroup.make("envelope").add(
  HttpApiEndpoint.post("envelope", "/api/:projectId/envelope/", {
    params,
    success: Schema.Struct({ id: Schema.NullOr(Schema.String) }),
    error: [
      MissingAuth,
      UnsupportedProtocolVersion,
      RequestBodyTooLarge,
      RequestBodyUnreadable,
      InvalidEnvelope,
      UnreadablePayload,
    ],
  }),
);
