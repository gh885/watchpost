import { Result } from "effect";
import type { Envelope, EnvelopeItem } from "./envelope.ts";
import type { ParseErrorCode, ParseFailure } from "./failure.ts";
import { decodeEnvelopeHeader, decodeItemHeader } from "./header.ts";
import { decodeUtf8, parseJsonObject } from "../json.ts";

const newline = 0x0a;

const fail = (code: ParseErrorCode, offset: number): Result.Result<never, ParseFailure> =>
  Result.fail({ code, offset });

type JsonLine = {
  raw: Record<string, unknown>;
  end: number;
};

type JsonLineCodes = {
  missingNewline: ParseErrorCode;
  notUtf8: ParseErrorCode;
  notJsonObject: ParseErrorCode;
};

const readJsonLine = (
  body: Uint8Array,
  start: number,
  codes: JsonLineCodes,
): Result.Result<JsonLine, ParseFailure> => {
  const end = body.indexOf(newline, start);
  if (end === -1) return fail(codes.missingNewline, start);

  const line = decodeUtf8(body.subarray(start, end));
  if (line === undefined) return fail(codes.notUtf8, start);

  const raw = parseJsonObject(line);
  if (raw === undefined) return fail(codes.notJsonObject, start);

  return Result.succeed({ raw, end });
};

const envelopeHeaderCodes: JsonLineCodes = {
  missingNewline: "EnvelopeHeaderMissingNewline",
  notUtf8: "EnvelopeHeaderNotUtf8",
  notJsonObject: "EnvelopeHeaderNotJsonObject",
};

const itemHeaderCodes: JsonLineCodes = {
  missingNewline: "ItemHeaderMissingNewline",
  notUtf8: "ItemHeaderNotUtf8",
  notJsonObject: "ItemHeaderNotJsonObject",
};

type PayloadRead = {
  payload: Uint8Array;
  cursor: number;
};

const readLinePayload = (body: Uint8Array, start: number): PayloadRead => {
  const end = body.indexOf(newline, start);
  if (end === -1) return { payload: body.subarray(start), cursor: body.byteLength };
  return { payload: body.subarray(start, end), cursor: end + 1 };
};

const readSizedPayload = (
  body: Uint8Array,
  start: number,
  length: number,
): Result.Result<PayloadRead, ParseFailure> => {
  const end = start + length;
  if (end > body.byteLength) return fail("ItemLengthOverflow", start);

  const terminator = body[end];
  if (terminator !== undefined && terminator !== newline) {
    return fail("ItemPayloadMissingNewline", end);
  }

  return Result.succeed({
    payload: body.subarray(start, end),
    cursor: terminator === newline ? end + 1 : end,
  });
};

export const parseEnvelope = (body: Uint8Array): Result.Result<Envelope, ParseFailure> => {
  const head = readJsonLine(body, 0, envelopeHeaderCodes);
  if (Result.isFailure(head)) return Result.fail(head.failure);

  const items: EnvelopeItem[] = [];
  let cursor = head.success.end + 1;

  while (cursor < body.byteLength) {
    const line = readJsonLine(body, cursor, itemHeaderCodes);
    if (Result.isFailure(line)) return Result.fail(line.failure);

    const header = decodeItemHeader(line.success.raw);
    if (header === undefined) return fail("ItemHeaderInvalid", cursor);

    const payloadStart = line.success.end + 1;

    if (header.length === undefined) {
      const read = readLinePayload(body, payloadStart);
      items.push({ header, payload: read.payload });
      cursor = read.cursor;
      continue;
    }

    const read = readSizedPayload(body, payloadStart, header.length);
    if (Result.isFailure(read)) return Result.fail(read.failure);

    items.push({ header, payload: read.success.payload });
    cursor = read.success.cursor;
  }

  return Result.succeed({ header: decodeEnvelopeHeader(head.success.raw), items });
};
