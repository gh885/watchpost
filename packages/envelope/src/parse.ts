import { Option, Result, Schema } from "effect"

import { decodeUtf8, discardInvalid, parseJsonObject } from "./field.ts"

const NEWLINE = 0x0a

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
  attachment_type: discardInvalid(Schema.String),
})

export type ItemHeader = typeof itemHeaderSchema.Type

export type EnvelopeItem = {
  header: ItemHeader
  payload: Uint8Array
}

export type Envelope = {
  header: EnvelopeHeader
  items: EnvelopeItem[]
}

const decodeHeader = Schema.decodeUnknownOption(envelopeHeaderSchema)
const decodeItemHeader = Schema.decodeUnknownOption(itemHeaderSchema)

const fail = (code: ParseErrorCode, offset: number): Result.Result<never, ParseFailure> =>
  Result.fail({ code, offset })

type JsonLineCodes = readonly [ParseErrorCode, ParseErrorCode, ParseErrorCode]

const ENVELOPE_CODES: JsonLineCodes = [
  "EnvelopeHeaderMissingNewline",
  "EnvelopeHeaderNotUtf8",
  "EnvelopeHeaderNotJsonObject",
]
const ITEM_CODES: JsonLineCodes = [
  "ItemHeaderMissingNewline",
  "ItemHeaderNotUtf8",
  "ItemHeaderNotJsonObject",
]

const readJsonLine = (
  body: Uint8Array,
  start: number,
  [missingNewline, notUtf8, notJsonObject]: JsonLineCodes,
): Result.Result<{ readonly raw: Record<string, unknown>; readonly end: number }, ParseFailure> => {
  const end = body.indexOf(NEWLINE, start)
  if (end === -1) return fail(missingNewline, start)
  const line = decodeUtf8(body.subarray(start, end))
  if (Option.isNone(line)) return fail(notUtf8, start)
  const raw = parseJsonObject(line.value)
  if (Option.isNone(raw)) return fail(notJsonObject, start)
  return Result.succeed({ raw: raw.value, end })
}

const readPayload = (
  body: Uint8Array,
  start: number,
  length: number | undefined,
): Result.Result<{ readonly payload: Uint8Array; readonly cursor: number }, ParseFailure> => {
  if (length === undefined) {
    const end = body.indexOf(NEWLINE, start)
    return Result.succeed(
      end === -1
        ? { payload: body.subarray(start), cursor: body.byteLength }
        : { payload: body.subarray(start, end), cursor: end + 1 },
    )
  }
  const end = start + length
  if (end > body.byteLength) return fail("ItemLengthOverflow", start)
  const terminator = body[end]
  if (terminator !== undefined && terminator !== NEWLINE) {
    return fail("ItemPayloadMissingNewline", end)
  }
  return Result.succeed({
    payload: body.subarray(start, end),
    cursor: terminator === NEWLINE ? end + 1 : end,
  })
}

export const parseEnvelope = (body: Uint8Array): Result.Result<Envelope, ParseFailure> => {
  const head = readJsonLine(body, 0, ENVELOPE_CODES)
  if (Result.isFailure(head)) return Result.fail(head.failure)

  const items: EnvelopeItem[] = []
  let cursor = head.success.end + 1

  while (cursor < body.byteLength) {
    const line = readJsonLine(body, cursor, ITEM_CODES)
    if (Result.isFailure(line)) return Result.fail(line.failure)

    const header = decodeItemHeader(line.success.raw)
    if (Option.isNone(header)) return fail("ItemHeaderInvalid", cursor)

    const read = readPayload(body, line.success.end + 1, header.value.length)
    if (Result.isFailure(read)) return Result.fail(read.failure)

    items.push({ header: header.value, payload: read.success.payload })
    cursor = read.success.cursor
  }

  return Result.succeed({
    header: Option.getOrElse(decodeHeader(head.success.raw), () => ({})),
    items,
  })
}
