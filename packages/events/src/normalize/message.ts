import { Option, type Struct } from "effect"
import quickFormat from "quick-format-unescaped"

import type { Message } from "../model.ts"
import { cleanNonEmpty } from "./text.ts"

const MAX_MESSAGE_LENGTH = 8192
const PLACEHOLDER_PATTERN = /%([%sdifjoO])/gu

const countPlaceholders = (template: string): number => {
  let count = 0
  for (const [, kind] of template.matchAll(PLACEHOLDER_PATTERN)) {
    if (kind !== "%") count += 1
  }
  return count
}

const renderMessage = ({ formatted, template, params }: Message): Option.Option<string> => {
  if (formatted !== undefined) return cleanNonEmpty(formatted, MAX_MESSAGE_LENGTH)
  if (template === undefined || params === undefined) return Option.none()
  const placeholderCount = countPlaceholders(template)
  if (params.length < placeholderCount) return Option.none()
  const rendered =
    placeholderCount === 0
      ? template.replaceAll("%%", "%")
      : quickFormat(template, params.slice(0, placeholderCount))
  return cleanNonEmpty(rendered, MAX_MESSAGE_LENGTH)
}

export const normalizeMessage = (message: Message): Option.Option<Message> => {
  const { params } = message
  const template = cleanNonEmpty(message.template, MAX_MESSAGE_LENGTH)
  const formatted = renderMessage(message)
  if (Option.isNone(template) && Option.isNone(formatted)) return Option.none()
  const normalized: Struct.Mutable<Message> = {}
  if (Option.isSome(template)) normalized.template = template.value
  if (Option.isSome(formatted)) normalized.formatted = formatted.value
  if (params !== undefined && params.length > 0) normalized.params = params
  return Option.some(normalized)
}
