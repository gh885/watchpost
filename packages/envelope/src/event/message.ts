import type { Message } from "@watchpost/events/interfaces"
import { Option, Schema } from "effect"

import { discardInvalid } from "../field.ts"

export const messageSchema = Schema.Struct({
  message: discardInvalid(Schema.String),
  formatted: discardInvalid(Schema.String),
  params: discardInvalid(Schema.Array(Schema.Unknown)),
})

export type MessageFields = typeof messageSchema.Type

export const mergeMessage = (
  message: Option.Option<string | MessageFields>,
  logentry: Option.Option<MessageFields>,
): Option.Option<Message> => {
  const fields = Option.filter(message, (value) => typeof value !== "string")
  const template = Option.orElse(
    Option.flatMap(fields, (value) => Option.fromUndefinedOr(value.message)),
    () => Option.flatMap(logentry, (value) => Option.fromUndefinedOr(value.message)),
  )
  const formatted = Option.orElse(
    Option.match(message, {
      onNone: () => Option.none(),
      onSome: (value) =>
        typeof value === "string" ? Option.some(value) : Option.fromUndefinedOr(value.formatted),
    }),
    () => Option.flatMap(logentry, (value) => Option.fromUndefinedOr(value.formatted)),
  )
  const params = Option.orElse(
    Option.flatMap(fields, (value) => Option.fromUndefinedOr(value.params)),
    () => Option.flatMap(logentry, (value) => Option.fromUndefinedOr(value.params)),
  )
  if (Option.isNone(template) && Option.isNone(formatted)) return Option.none()
  return Option.some({
    ...(Option.isSome(template) ? { template: template.value } : {}),
    ...(Option.isSome(formatted) ? { formatted: formatted.value } : {}),
    ...(Option.isSome(params) ? { params: params.value } : {}),
  })
}
