import { EventTypeSchema, LevelSchema, type Event, type EventType } from "@watchpost/interfaces";
import { Option, Result, Schema } from "effect";
import { decodeUtf8, parseJsonObject } from "../json.ts";

const protocolEventTypeSchema = Schema.Literals(["error", "default", "transaction", "generic"]);

export const PayloadErrorSchema = Schema.Literals(["MalformedPayload", "UnsupportedType"]);

export type PayloadErrorCode = typeof PayloadErrorSchema.Type;

type EventFields = Omit<Event, "event_id" | "timestamp"> &
  Partial<Pick<Event, "event_id" | "timestamp">>;

const decodeProtocolEventType = Schema.decodeUnknownOption(protocolEventTypeSchema);
const decodeInternalEventType = Schema.decodeUnknownOption(EventTypeSchema);
const decodeLevel = Schema.decodeUnknownOption(LevelSchema);
const decodeEventId = Schema.decodeUnknownOption(Schema.String);
const decodeTimestamp = Schema.decodeUnknownOption(Schema.Finite);
const decodePlatform = Schema.decodeUnknownOption(Schema.String);

const decodeEventType = (value: unknown): EventType | undefined => {
  const protocolType =
    Option.getOrUndefined(decodeProtocolEventType(value)) ??
    (value === undefined ? "default" : undefined);

  if (protocolType === undefined) return undefined;
  return protocolType === "default"
    ? "error"
    : Option.getOrUndefined(decodeInternalEventType(protocolType));
};

export const decodePayload = (
  payload: Uint8Array,
): Result.Result<EventFields, PayloadErrorCode> => {
  const text = decodeUtf8(payload);
  if (text === undefined) return Result.fail("MalformedPayload");

  const body = parseJsonObject(text);
  if (body === undefined) return Result.fail("MalformedPayload");

  const type = decodeEventType(body.type);
  if (type === undefined) return Result.fail("UnsupportedType");

  return Result.succeed({
    type,
    event_id: Option.getOrUndefined(decodeEventId(body.event_id)),
    timestamp: Option.getOrUndefined(decodeTimestamp(body.timestamp)),
    level: Option.getOrUndefined(decodeLevel(body.level)),
    platform: Option.getOrUndefined(decodePlatform(body.platform)),
  });
};
