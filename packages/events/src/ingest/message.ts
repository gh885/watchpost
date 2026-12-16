import type { Message } from "@watchpost/events/interfaces"
import { Option } from "effect"

import { cleanNonEmpty, present } from "./text.ts"

const MAX_MESSAGE_LENGTH = 8192
const PLACEHOLDER_PATTERN = /%([%sdifjoO])/gu

const format = (template: string, params: readonly unknown[]): Option.Option<string> => {
  let cursor = 0
  const missing: boolean[] = []
  const text = template.replaceAll(PLACEHOLDER_PATTERN, (match, kind: string) => {
    if (kind === "%") return "%"
    if (cursor >= params.length) {
      missing.push(true)
      return match
    }
    const value = params[cursor++]
    return kind === "j"
      ? Option.getOrElse(Option.fromUndefinedOr(JSON.stringify(value)), () => String(value))
      : String(value)
  })
  return missing.length > 0 ? Option.none() : Option.some(text)
}

export const normalizeMessage = (message: Option.Option<Message>): Option.Option<Message> =>
  Option.flatMap(message, (value) => {
    const template = Option.fromUndefinedOr(value.template)
    const rendered = Option.flatMap(template, (text) =>
      Option.flatMap(Option.fromUndefinedOr(value.params), (params) => format(text, params)),
    )
    const formatted = cleanNonEmpty(
      Option.orElse(Option.fromUndefinedOr(value.formatted), () => rendered),
      MAX_MESSAGE_LENGTH,
    )
    const cleanedTemplate = cleanNonEmpty(template, MAX_MESSAGE_LENGTH)
    if (Option.isNone(cleanedTemplate) && Option.isNone(formatted)) return Option.none()
    return Option.some({
      ...present("template", cleanedTemplate),
      ...present("formatted", formatted),
      ...present(
        "params",
        Option.filter(Option.fromUndefinedOr(value.params), (entries) => entries.length > 0),
      ),
    })
  })
