import type { Message } from "@watchpost/events/interfaces"
import { Option } from "effect"
import quickFormat from "quick-format-unescaped"

import { cleanNonEmpty, present } from "./text.ts"

const MAX_MESSAGE_LENGTH = 8192
const PLACEHOLDER_PATTERN = /%([%sdifjoO])/gu

const countPlaceholders = (template: string): number => {
  let count = 0
  for (const [, kind] of template.matchAll(PLACEHOLDER_PATTERN)) {
    if (kind !== "%") count += 1
  }
  return count
}

const format = (template: string, params: readonly unknown[]): Option.Option<string> => {
  const placeholderCount = countPlaceholders(template)
  if (params.length < placeholderCount) return Option.none()
  return Option.some(
    placeholderCount === 0
      ? template.replaceAll("%%", "%")
      : quickFormat(template, params.slice(0, placeholderCount)),
  )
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
