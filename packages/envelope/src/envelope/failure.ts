export const parseErrorCodes = [
  "EnvelopeHeaderMissingNewline",
  "EnvelopeHeaderNotUtf8",
  "EnvelopeHeaderNotJsonObject",
  "ItemHeaderMissingNewline",
  "ItemHeaderNotUtf8",
  "ItemHeaderNotJsonObject",
  "ItemHeaderInvalid",
  "ItemLengthOverflow",
  "ItemPayloadMissingNewline",
] as const;

export type ParseErrorCode = (typeof parseErrorCodes)[number];

export type ParseFailure = {
  code: ParseErrorCode;
  offset: number;
};

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: ParseFailure };
