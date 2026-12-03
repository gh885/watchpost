import { Schema } from "effect"

const ParseErrorCodeSchema = Schema.Literals([
  "EnvelopeHeaderMissingNewline",
  "EnvelopeHeaderNotUtf8",
  "EnvelopeHeaderNotJsonObject",
  "ItemHeaderMissingNewline",
  "ItemHeaderNotUtf8",
  "ItemHeaderNotJsonObject",
  "ItemHeaderInvalid",
  "ItemLengthOverflow",
  "ItemPayloadMissingNewline",
])

export type ParseErrorCode = typeof ParseErrorCodeSchema.Type

export type ParseFailure = {
  readonly code: ParseErrorCode
  readonly offset: number
}
