import type { RawEvent } from "@watchpost/events/interfaces"
import cardValidator from "card-validator"
import { Predicate } from "effect"
import { electronicFormatIBAN, isValidIBAN } from "ibantools"

import {
  BEARER_TOKEN_REGEX,
  COOKIE_KEY_REGEX,
  CREDITCARD_REGEX,
  IBAN_REGEX,
  JWT_REGEX,
  PEM_BEGIN_REGEX,
  PEM_END_REGEX,
  REDACTED_TEXT,
  SENSITIVE_COOKIE_KEY_REGEX,
  SENSITIVE_COOKIE_PAIR_REGEX,
  SENSITIVE_KEY_REGEX,
  URL_AUTH_REGEX,
  USERPATH_REGEX,
  US_SSN_REGEX,
} from "./regexes.ts"

const PAIR_LIST_KEYS = new Set(["headers", "tags"])

const isDigit = (character: string | undefined): boolean =>
  character !== undefined && character >= "0" && character <= "9"

const isCreditCardMatch = (match: string, offset: number, full: string): boolean => {
  if (full[offset - 1] === "." && isDigit(full[offset - 2])) return false
  const end = offset + match.length
  if (full[end] === "." && isDigit(full[end + 1])) return false
  return cardValidator.number(match).isValid
}

const isIbanMatch = (match: string): boolean => isValidIBAN(electronicFormatIBAN(match) ?? match)

const maskTrailing = (match: string, captured: string): string =>
  `${match.slice(0, match.length - captured.length)}${REDACTED_TEXT}`

const redactPemKeys = (value: string): string => {
  if (!value.includes("-----BEGIN") || !value.includes("-----END")) return value
  const beginRe = new RegExp(PEM_BEGIN_REGEX.source, PEM_BEGIN_REGEX.flags)
  const endRe = new RegExp(PEM_END_REGEX.source, PEM_END_REGEX.flags)
  const parts: string[] = []
  let cursor = 0
  while (cursor < value.length) {
    beginRe.lastIndex = cursor
    const begin = beginRe.exec(value)
    if (begin === null) break
    const bodyStart = begin.index + begin[0].length
    if (bodyStart + 1 >= value.length) break
    endRe.lastIndex = bodyStart + 1
    const end = endRe.exec(value)
    if (end === null) break
    parts.push(value.slice(cursor, bodyStart), REDACTED_TEXT, end[0])
    cursor = end.index + end[0].length
  }
  if (cursor === 0) return value
  parts.push(value.slice(cursor))
  return parts.join("")
}

const redactString = (value: string, key: string | undefined): string => {
  let redacted = value
    .replace(BEARER_TOKEN_REGEX, (_match: string, prefix: string) => `${prefix}${REDACTED_TEXT}`)
    .replace(JWT_REGEX, REDACTED_TEXT)
    .replace(CREDITCARD_REGEX, (match: string, offset: number, full: string) =>
      isCreditCardMatch(match, offset, full) ? REDACTED_TEXT : match,
    )
    .replace(IBAN_REGEX, (match: string) => (isIbanMatch(match) ? REDACTED_TEXT : match))
    .replace(US_SSN_REGEX, REDACTED_TEXT)
  if (redacted.includes("//") && redacted.includes("@")) {
    redacted = redacted.replace(
      URL_AUTH_REGEX,
      (_match: string, prefix: string) => `${prefix}${REDACTED_TEXT}@`,
    )
  }
  if (redacted.includes("/") || redacted.includes("\\")) {
    redacted = redacted.replace(USERPATH_REGEX, (match: string) =>
      maskTrailing(match, match.split(/[\\/]/).at(-1) ?? ""),
    )
  }
  redacted = redactPemKeys(redacted)
  return key !== undefined && COOKIE_KEY_REGEX.test(key)
    ? redacted.replace(SENSITIVE_COOKIE_PAIR_REGEX, (match: string, secret: string) =>
        maskTrailing(match, secret),
      )
    : redacted
}

type PathContext = {
  readonly depth: number
  readonly rootKey: string | undefined
  readonly key: string | undefined
}

const childContext = (parent: PathContext, key: string): PathContext => ({
  depth: parent.depth + 1,
  rootKey: parent.depth === 0 ? key : parent.rootKey,
  key,
})

const isProtectedContext = (context: PathContext): boolean => {
  const key = context.key?.toLowerCase()
  if (key === "debug_meta" || key === "user-agent") return true
  if (context.depth === 1 && (context.rootKey === "message" || context.rootKey === "logentry")) {
    return true
  }
  return context.rootKey === "exception" && key === "value"
}

type ScrubTask = {
  readonly value: unknown
  readonly context: PathContext
  readonly assign: (resolved: unknown) => void
}

const scheduleValue = (
  value: unknown,
  context: PathContext,
  assign: (resolved: unknown) => void,
  stack: ScrubTask[],
): void => {
  if (typeof value === "string") {
    assign(isProtectedContext(context) ? value : redactString(value, context.key))
    return
  }
  if (Array.isArray(value) || Predicate.isObject(value)) {
    stack.push({ value, context, assign })
    return
  }
  assign(value)
}

const scheduleEntry = (
  key: string,
  entry: unknown,
  parent: PathContext,
  assign: (resolved: unknown) => void,
  stack: ScrubTask[],
): void => {
  const context = childContext(parent, key)
  if (isProtectedContext(context)) {
    assign(entry)
    return
  }
  if (SENSITIVE_KEY_REGEX.test(key) || SENSITIVE_COOKIE_KEY_REGEX.test(key)) {
    assign(REDACTED_TEXT)
    return
  }
  scheduleValue(entry, context, assign, stack)
}

const expandArray = (
  source: readonly unknown[],
  context: PathContext,
  assign: (resolved: unknown) => void,
  stack: ScrubTask[],
): void => {
  const target: unknown[] = Array.from({ length: source.length })
  assign(target)
  const parentKey = context.key?.toLowerCase()
  const treatAsPairs = parentKey !== undefined && PAIR_LIST_KEYS.has(parentKey)
  for (let index = source.length - 1; index >= 0; index--) {
    const item = source[index]
    if (treatAsPairs && Array.isArray(item) && item.length === 2 && typeof item[0] === "string") {
      const pairKey = item[0]
      const pair: [string, unknown] = [pairKey, undefined]
      target[index] = pair
      scheduleEntry(
        pairKey,
        item[1],
        context,
        (resolved) => {
          pair[1] = resolved
        },
        stack,
      )
    } else {
      scheduleValue(
        item,
        childContext(context, String(index)),
        (resolved) => {
          target[index] = resolved
        },
        stack,
      )
    }
  }
}

const expandObject = (
  source: RawEvent,
  context: PathContext,
  assign: (resolved: unknown) => void,
  stack: ScrubTask[],
): void => {
  const target: Record<string, unknown> = {}
  assign(target)
  const entries = Object.entries(source)
  for (const [key] of entries) {
    target[key] = undefined
  }
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = entries[index]
    if (entry === undefined) continue
    const [key, value] = entry
    scheduleEntry(
      key,
      value,
      context,
      (resolved) => {
        target[key] = resolved
      },
      stack,
    )
  }
}

export const scrubEvent = (raw: RawEvent): RawEvent => {
  let root: Record<string, unknown> = {}
  const stack: ScrubTask[] = []
  expandObject(
    raw,
    { depth: 0, rootKey: undefined, key: undefined },
    (resolved) => {
      if (Predicate.isObject(resolved) && !Array.isArray(resolved)) {
        root = resolved
      }
    },
    stack,
  )
  while (stack.length > 0) {
    const task = stack.pop()
    if (task === undefined) continue
    if (Array.isArray(task.value)) {
      expandArray(task.value, task.context, task.assign, stack)
    } else if (Predicate.isObject(task.value)) {
      expandObject(task.value, task.context, task.assign, stack)
    }
  }
  return root
}
