import type { Message } from "@watchpost/events/interfaces"
import { Option } from "effect"

import { clean } from "../text.ts"
import { format } from "./format.ts"

const MAX_MESSAGE_LENGTH = 8192

const cleanText = (text: Option.Option<string>): Option.Option<string> =>
  Option.flatMap(text, (value) => {
    const cleaned = clean(value, MAX_MESSAGE_LENGTH)
    return cleaned === "" ? Option.none() : Option.some(cleaned)
  })

export const normalizeMessage = (message: Option.Option<Message>): Option.Option<Message> =>
  Option.flatMap(message, (value) => {
    const template = Option.fromUndefinedOr(value.template)
    const rendered = Option.flatMap(template, (text) =>
      Option.flatMap(Option.fromUndefinedOr(value.params), (params) => format(text, params)),
    )
    const formatted = cleanText(
      Option.orElse(Option.fromUndefinedOr(value.formatted), () => rendered),
    )
    const cleanedTemplate = cleanText(template)
    const params = Option.filter(
      Option.fromUndefinedOr(value.params),
      (entries) => entries.length > 0,
    )
    if (Option.isNone(cleanedTemplate) && Option.isNone(formatted)) return Option.none()
    return Option.some({
      ...(Option.isSome(cleanedTemplate) ? { template: cleanedTemplate.value } : {}),
      ...(Option.isSome(formatted) ? { formatted: formatted.value } : {}),
      ...(Option.isSome(params) ? { params: params.value } : {}),
    })
  })
