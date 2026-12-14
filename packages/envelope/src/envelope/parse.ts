import { Option, Result } from "effect"

import { decodeUtf8, parseJsonObject } from "../json.ts"
import type { Envelope, EnvelopeItem } from "./envelope.ts"
import type { ParseErrorCode, ParseFailure } from "./failure.ts"
import { decodeEnvelopeHeader, decodeItemHeader } from "./header.ts"

const NEWLINE = 0x0a

const fail = (code: ParseErrorCode, offset: number): Result.Result<never, ParseFailure> =>
  Result.fail({ code, offset })

type JsonLine = {
  raw: Record<string, unknown>
  end: number
}

type JsonLineCodes = {
  missingNewline: ParseErrorCode
  notUtf8: ParseErrorCode
  notJsonObject: ParseErrorCode
}

const readJsonLine = (
  body: Uint8Array,
  start: number,
  codes: JsonLineCodes,
): Result.Result<JsonLine, ParseFailure> => {
  const end = body.indexOf(NEWLINE, start)
  if (end === -1) return fail(codes.missingNewline, start)

  const line = decodeUtf8(body.subarray(start, end))
  if (Option.isNone(line)) return fail(codes.notUtf8, start)

  const raw = parseJsonObject(line.value)
  if (Option.isNone(raw)) return fail(codes.notJsonObject, start)

  return Result.succeed({ raw: raw.value, end })
}

const ENVELOPE_HEADER_CODES: JsonLineCodes = {
  missingNewline: "EnvelopeHeaderMissingNewline",
  notUtf8: "EnvelopeHeaderNotUtf8",
  notJsonObject: "EnvelopeHeaderNotJsonObject",
}

const ITEM_HEADER_CODES: JsonLineCodes = {
  missingNewline: "ItemHeaderMissingNewline",
  notUtf8: "ItemHeaderNotUtf8",
  notJsonObject: "ItemHeaderNotJsonObject",
}

type PayloadRead = {
  payload: Uint8Array
  cursor: number
}

const readLinePayload = (body: Uint8Array, start: number): PayloadRead => {
  const end = body.indexOf(NEWLINE, start)
  if (end === -1) return { payload: body.subarray(start), cursor: body.byteLength }
  return { payload: body.subarray(start, end), cursor: end + 1 }
}

const readSizedPayload = (
  body: Uint8Array,
  start: number,
  length: number,
): Result.Result<PayloadRead, ParseFailure> => {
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
  const head = readJsonLine(body, 0, ENVELOPE_HEADER_CODES)
  if (Result.isFailure(head)) return Result.fail(head.failure)

  const items: EnvelopeItem[] = []
  let cursor = head.success.end + 1

  while (cursor < body.byteLength) {
    const line = readJsonLine(body, cursor, ITEM_HEADER_CODES)
    if (Result.isFailure(line)) return Result.fail(line.failure)

    const header = decodeItemHeader(line.success.raw)
    if (Option.isNone(header)) return fail("ItemHeaderInvalid", cursor)

    const payloadStart = line.success.end + 1

    const read = Option.match(Option.fromUndefinedOr(header.value.length), {
      onNone: () => Result.succeed(readLinePayload(body, payloadStart)),
      onSome: (length) => readSizedPayload(body, payloadStart, length),
    })
    if (Result.isFailure(read)) return Result.fail(read.failure)

    items.push({ header: header.value, payload: read.success.payload })
    cursor = read.success.cursor
  }

  return Result.succeed({ header: decodeEnvelopeHeader(head.success.raw), items })
}
