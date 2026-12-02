import { Predicate } from "effect";
import type { EnvelopeHeader, ItemHeader } from "./envelope.ts";

const isLength = (value: unknown): value is number =>
  Predicate.isNumber(value) && Number.isSafeInteger(value) && value >= 0;

export const decodeEnvelopeHeader = (raw: Record<string, unknown>): EnvelopeHeader => ({
  ...(Predicate.isString(raw.event_id) ? { event_id: raw.event_id } : {}),
  ...(Predicate.isString(raw.sent_at) ? { sent_at: raw.sent_at } : {}),
  ...(Predicate.isString(raw.dsn) ? { dsn: raw.dsn } : {}),
  ...(raw.sdk === undefined ? {} : { sdk: raw.sdk }),
  ...(raw.trace === undefined ? {} : { trace: raw.trace }),
});

export const decodeItemHeader = (raw: Record<string, unknown>): ItemHeader | undefined => {
  if (!Predicate.isString(raw.type) || raw.type === "") return undefined;
  if (raw.length !== undefined && !isLength(raw.length)) return undefined;

  return {
    type: raw.type,
    ...(isLength(raw.length) ? { length: raw.length } : {}),
    ...(Predicate.isString(raw.content_type) ? { content_type: raw.content_type } : {}),
    ...(Predicate.isString(raw.filename) ? { filename: raw.filename } : {}),
  };
};
