import { Option, Schema } from "effect"

import { discardInvalid } from "../field.ts"

const envelopeHeaderSchema = Schema.Struct({
  event_id: discardInvalid(Schema.String),
  sent_at: discardInvalid(Schema.String),
  dsn: discardInvalid(Schema.String),
  sdk: Schema.optionalKey(Schema.Unknown),
  trace: Schema.optionalKey(Schema.Unknown),
})

export type EnvelopeHeader = typeof envelopeHeaderSchema.Type

const itemHeaderSchema = Schema.Struct({
  type: Schema.NonEmptyString,
  length: Schema.optionalKey(Schema.Natural),
  content_type: discardInvalid(Schema.String),
  filename: discardInvalid(Schema.String),
})

export type ItemHeader = typeof itemHeaderSchema.Type

const decodeHeader = Schema.decodeUnknownOption(envelopeHeaderSchema)

export const decodeEnvelopeHeader = (raw: Record<string, unknown>): EnvelopeHeader =>
  Option.getOrElse(decodeHeader(raw), () => ({}))

const decodeItem = Schema.decodeUnknownOption(itemHeaderSchema)

export const decodeItemHeader = (raw: Record<string, unknown>) => decodeItem(raw)
