import { EventTypeSchema, LevelSchema, type Event } from "@watchpost/interfaces";
import { Result, Schema } from "effect";
import { decodeUtf8, parseJsonObject } from "../json.ts";
import { contextsSchema } from "./contexts.ts";
import { exceptionSchema, normalizeException } from "./exception.ts";
import { discardInvalid } from "../field.ts";
import { messageSchema, normalizeMessage } from "./message.ts";

export const PayloadErrorSchema = Schema.Literals(["MalformedPayload", "UnsupportedType"]);

export type PayloadErrorCode = typeof PayloadErrorSchema.Type;

type EventFields = Omit<Event, "event_id" | "timestamp"> &
  Partial<Pick<Event, "event_id" | "timestamp">>;

const payloadSchema = Schema.Struct({
  type: Schema.optional(Schema.Union([EventTypeSchema, Schema.Literal("default")])),
  event_id: discardInvalid(Schema.String),
  timestamp: discardInvalid(Schema.Finite),
  level: discardInvalid(LevelSchema),
  platform: discardInvalid(Schema.String),
  environment: discardInvalid(Schema.String),
  release: discardInvalid(Schema.String),
  message: discardInvalid(Schema.Union([Schema.String, messageSchema])),
  logentry: discardInvalid(messageSchema),
  exception: discardInvalid(exceptionSchema),
  contexts: discardInvalid(contextsSchema),
  fingerprint: discardInvalid(Schema.Array(Schema.String)),
});

const decodeFields = Schema.decodeUnknownResult(payloadSchema);

export const decodePayload = (
  payload: Uint8Array,
): Result.Result<EventFields, PayloadErrorCode> => {
  const text = decodeUtf8(payload);
  if (text === undefined) return Result.fail("MalformedPayload");

  const body = parseJsonObject(text);
  if (body === undefined) return Result.fail("MalformedPayload");

  const decoded = decodeFields(body);
  if (Result.isFailure(decoded)) return Result.fail("UnsupportedType");

  const { logentry, ...fields } = decoded.success;
  return Result.succeed({
    ...fields,
    type: fields.type === undefined || fields.type === "default" ? "error" : fields.type,
    message: normalizeMessage({ message: fields.message, logentry }),
    exception: normalizeException(fields.exception),
  });
};
