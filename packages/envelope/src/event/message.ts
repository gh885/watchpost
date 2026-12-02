import type { Message } from "@watchpost/interfaces";
import { Schema } from "effect";
import { discardInvalid } from "../field.ts";

export const messageSchema = Schema.Struct({
  message: discardInvalid(Schema.String),
  formatted: discardInvalid(Schema.String),
});

export const normalizeMessage = (fields: {
  readonly message?: string | typeof messageSchema.Type | undefined;
  readonly logentry?: typeof messageSchema.Type | undefined;
}): Message | undefined => {
  const message = typeof fields.message === "string" ? undefined : fields.message;
  const template = message?.message ?? fields.logentry?.message;
  const formatted =
    (typeof fields.message === "string" ? fields.message : message?.formatted) ??
    fields.logentry?.formatted;

  return template === undefined && formatted === undefined ? undefined : { template, formatted };
};
