import { Option, Schema } from "effect";
import { discardInvalid } from "../field.ts";

const envelopeHeaderSchema = Schema.Struct({
  event_id: discardInvalid(Schema.String),
  sent_at: discardInvalid(Schema.String),
  dsn: discardInvalid(Schema.String),
  sdk: Schema.optional(Schema.Unknown),
  trace: Schema.optional(Schema.Unknown),
});

const itemHeaderSchema = Schema.Struct({
  type: Schema.NonEmptyString,
  length: Schema.optional(Schema.Natural),
  content_type: discardInvalid(Schema.String),
  filename: discardInvalid(Schema.String),
});

export const decodeEnvelopeHeader = Schema.decodeUnknownSync(envelopeHeaderSchema);
const decodeItem = Schema.decodeUnknownOption(itemHeaderSchema);

export const decodeItemHeader = (raw: Record<string, unknown>) =>
  Option.getOrUndefined(decodeItem(raw));
