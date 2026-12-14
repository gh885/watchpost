import type { RawEvent } from "@watchpost/events/interfaces"
import { Predicate } from "effect"

import {
  BEARER_TOKEN_REGEX,
  COOKIE_KEY_REGEX,
  CREDITCARD_REGEX,
  IBAN_REGEX,
  JWT_REGEX,
  PEM_KEY_REGEX,
  REDACTED_TEXT,
  SENSITIVE_COOKIE_KEY_REGEX,
  SENSITIVE_COOKIE_PAIR_REGEX,
  SENSITIVE_KEY_REGEX,
  URL_AUTH_REGEX,
  USERPATH_REGEX,
  US_SSN_REGEX,
} from "./regexes.ts"

const isLuhnValid = (value: string): boolean => {
  const digits = value
    .split("")
    .filter((character) => character >= "0" && character <= "9")
    .toReversed()
  let sum = 0
  for (const [index, character] of digits.entries()) {
    const digit = Number(character)
    if (index % 2 === 0) sum += digit
    else sum += digit > 4 ? digit * 2 - 9 : digit * 2
  }
  return sum % 10 === 0
}

const isDigit = (character: string | undefined): boolean =>
  character !== undefined && character >= "0" && character <= "9"

const isCreditCardMatch = (match: string, offset: number, full: string): boolean => {
  if (full[offset - 1] === "." && isDigit(full[offset - 2])) return false
  const end = offset + match.length
  if (full[end] === "." && isDigit(full[end + 1])) return false
  return isLuhnValid(match)
}

const maskTrailing = (match: string, captured: string): string =>
  `${match.slice(0, match.length - captured.length)}${REDACTED_TEXT}`

const redactBody = (value: string): string =>
  value
    .replace(BEARER_TOKEN_REGEX, (_match: string, prefix: string) => `${prefix}${REDACTED_TEXT}`)
    .replace(JWT_REGEX, REDACTED_TEXT)
    .replace(CREDITCARD_REGEX, (match: string, offset: number, full: string) =>
      isCreditCardMatch(match, offset, full) ? REDACTED_TEXT : match,
    )
    .replace(IBAN_REGEX, REDACTED_TEXT)
    .replace(US_SSN_REGEX, REDACTED_TEXT)
    .replace(URL_AUTH_REGEX, (_match: string, prefix: string) => `${prefix}${REDACTED_TEXT}@`)
    .replace(USERPATH_REGEX, (match: string) =>
      maskTrailing(match, match.split(/[\\/]/).at(-1) ?? ""),
    )
    .replace(PEM_KEY_REGEX, (match: string, body: string) => match.replace(body, REDACTED_TEXT))

const redactString = (value: string, key: string | undefined): string => {
  const redacted = redactBody(value)
  return key !== undefined && COOKIE_KEY_REGEX.test(key)
    ? redacted.replace(SENSITIVE_COOKIE_PAIR_REGEX, (match: string, secret: string) =>
        maskTrailing(match, secret),
      )
    : redacted
}

const PAIR_LIST_KEYS = new Set(["headers", "tags"])

const isProtectedPath = (path: readonly string[]): boolean => {
  const key = path.at(-1)?.toLowerCase()
  if (key === "debug_meta" || path.includes("debug_meta")) return true
  if (key === "user-agent") return true
  if (path.length === 1 && (path[0] === "message" || path[0] === "logentry")) return true
  return path[0] === "exception" && key === "value"
}

const isKeyValuePair = (item: unknown): item is readonly [string, unknown] =>
  Array.isArray(item) && item.length === 2 && typeof item[0] === "string"

const scrubEntry = (key: string, entry: unknown, entryPath: readonly string[]): unknown => {
  if (isProtectedPath(entryPath)) return entry
  if (SENSITIVE_KEY_REGEX.test(key) || SENSITIVE_COOKIE_KEY_REGEX.test(key)) return REDACTED_TEXT
  return scrubValue(entry, entryPath)
}

const scrubValue = (value: unknown, path: readonly string[]): unknown => {
  if (typeof value === "string") {
    return isProtectedPath(path) ? value : redactString(value, path.at(-1))
  }
  if (Array.isArray(value)) {
    const parentKey = path.at(-1)?.toLowerCase()
    const treatAsPairs = parentKey !== undefined && PAIR_LIST_KEYS.has(parentKey)
    return value.map((item, index) => {
      if (treatAsPairs && isKeyValuePair(item)) {
        const [pairKey, pairValue] = item
        return [pairKey, scrubEntry(pairKey, pairValue, [...path, pairKey])]
      }
      return scrubValue(item, [...path, String(index)])
    })
  }
  if (Predicate.isObject(value)) return scrubRecord(value, path)
  return value
}

const scrubRecord = (record: RawEvent, path: readonly string[]): Record<string, unknown> => {
  const result: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(record)) {
    result[key] = scrubEntry(key, entry, [...path, key])
  }
  return result
}

export const scrubEvent = (raw: RawEvent): RawEvent => scrubRecord(raw, [])
