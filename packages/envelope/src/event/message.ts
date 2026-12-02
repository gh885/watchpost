import type { Message } from "@watchpost/interfaces";
import { Schema } from "effect";
import { discardInvalid } from "../field.ts";

export const messageSchema = Schema.Struct({
  message: discardInvalid(Schema.String),
  formatted: discardInvalid(Schema.String),
  params: discardInvalid(Schema.Array(Schema.Unknown)),
});

type MessageFields = typeof messageSchema.Type;

export const normalizeMessage = (fields: {
  readonly message?: string | MessageFields | undefined;
  readonly logentry?: MessageFields | undefined;
}): Message | undefined => {
  const message = typeof fields.message === "string" ? undefined : fields.message;
  const template = message?.message ?? fields.logentry?.message;
  const formatted =
    (typeof fields.message === "string" ? fields.message : message?.formatted) ??
    fields.logentry?.formatted;
  const params = message?.params ?? fields.logentry?.params;

  return template === undefined && formatted === undefined
    ? undefined
    : { template, formatted, params };
};
