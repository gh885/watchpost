import type { RawEvent } from "@watchpost/events/interfaces"
import { Predicate } from "effect"

import { REDACTED_TEXT } from "./scrub/regexes.ts"

const MAX_BREADCRUMBS = 100
const MAX_TAGS = 200
const MAX_TAG_KEY_LENGTH = 200
const MAX_TAG_VALUE_LENGTH = 200
const MAX_REQUEST_HEADERS = 100
const MAX_DATABAG_DEPTH = 5
const MAX_DATABAG_ENTRIES = 100
const MAX_DATABAG_STRING_LENGTH = 4096
const MAX_RAW_DEPTH = 10
const MAX_RAW_STRING_LENGTH = 8192

const PROTECTED_ROOT_KEYS = new Set([
  "type",
  "event_id",
  "timestamp",
  "start_timestamp",
  "level",
  "platform",
  "environment",
  "release",
  "transaction",
  "message",
  "logentry",
  "exception",
  "spans",
  "measurements",
  "user",
  "fingerprint",
  "debug_meta",
  "sdk",
  "version",
])

type TrimLimits = {
  readonly maxDepth: number
  readonly maxEntries: number
  readonly maxStringLength: number
}

const DATABAG_LIMITS: TrimLimits = {
  maxDepth: MAX_DATABAG_DEPTH,
  maxEntries: MAX_DATABAG_ENTRIES,
  maxStringLength: MAX_DATABAG_STRING_LENGTH,
}

const GENERIC_LIMITS: TrimLimits = {
  maxDepth: MAX_RAW_DEPTH,
  maxEntries: MAX_DATABAG_ENTRIES,
  maxStringLength: MAX_RAW_STRING_LENGTH,
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Predicate.isObject(value) && !Array.isArray(value)

const trimString = (value: string, limit: number): string => {
  if (value.length <= limit) return value
  let units = 0
  let cursor = 0
  while (cursor < value.length && units < limit) {
    if (value.startsWith(REDACTED_TEXT, cursor)) {
      cursor += REDACTED_TEXT.length
    } else {
      cursor += 1
    }
    units += 1
  }
  return cursor >= value.length ? value : value.slice(0, cursor)
}

type TrimTask = {
  readonly value: unknown
  readonly depth: number
  readonly limits: TrimLimits
  readonly assign: (resolved: unknown) => void
}

const isContainer = (value: unknown): boolean => Array.isArray(value) || isRecord(value)

const trimValueIterative = (root: unknown, limits: TrimLimits): unknown => {
  let result: unknown = undefined
  const stack: TrimTask[] = [
    {
      value: root,
      depth: 0,
      limits,
      assign: (resolved) => {
        result = resolved
      },
    },
  ]

  while (stack.length > 0) {
    const task = stack.pop()
    if (task === undefined) continue
    const { value, depth, assign } = task

    if (typeof value === "string") {
      assign(trimString(value, task.limits.maxStringLength))
      continue
    }

    if (Array.isArray(value)) {
      if (depth >= task.limits.maxDepth) {
        assign(undefined)
        continue
      }
      const nextDepth = depth + 1
      const kept = value
        .slice(0, task.limits.maxEntries)
        .filter((item) => !(nextDepth >= task.limits.maxDepth && isContainer(item)))
      const target: unknown[] = Array.from({ length: kept.length })
      assign(target)
      for (let index = kept.length - 1; index >= 0; index--) {
        stack.push({
          value: kept[index],
          depth: nextDepth,
          limits: task.limits,
          assign: (resolved) => {
            target[index] = resolved
          },
        })
      }
      continue
    }

    if (isRecord(value)) {
      if (depth >= task.limits.maxDepth) {
        assign(undefined)
        continue
      }
      const nextDepth = depth + 1
      const entries = Object.entries(value)
        .slice(0, task.limits.maxEntries)
        .filter(([, child]) => !(nextDepth >= task.limits.maxDepth && isContainer(child)))
      const target: Record<string, unknown> = {}
      assign(target)
      for (let index = entries.length - 1; index >= 0; index--) {
        const entry = entries[index]
        if (entry === undefined) continue
        const [key, child] = entry
        stack.push({
          value: child,
          depth: nextDepth,
          limits: task.limits,
          assign: (resolved) => {
            if (resolved !== undefined) target[key] = resolved
          },
        })
      }
      continue
    }

    assign(value)
  }

  return result
}

const trimBreadcrumbs = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value
      .slice(-MAX_BREADCRUMBS)
      .map((entry) => trimValueIterative(entry, DATABAG_LIMITS))
      .filter((entry) => entry !== undefined)
  }
  if (isRecord(value) && Array.isArray(value.values)) {
    return {
      ...value,
      values: value.values
        .slice(-MAX_BREADCRUMBS)
        .map((entry) => trimValueIterative(entry, DATABAG_LIMITS))
        .filter((entry) => entry !== undefined),
    }
  }
  return trimValueIterative(value, DATABAG_LIMITS)
}

const trimTagValue = (value: unknown): unknown =>
  typeof value === "string" ? trimString(value, MAX_TAG_VALUE_LENGTH) : value

const trimTagItem = (item: unknown): unknown => {
  if (Array.isArray(item) && item.length === 2 && typeof item[0] === "string") {
    const pairValue: unknown = item[1]
    return [trimString(item[0], MAX_TAG_KEY_LENGTH), trimTagValue(pairValue)] as const
  }
  if (isRecord(item)) {
    const next: Record<string, unknown> = { ...item }
    if (typeof item.key === "string") next.key = trimString(item.key, MAX_TAG_KEY_LENGTH)
    if (item.value !== undefined) next.value = trimTagValue(item.value)
    return next
  }
  return trimValueIterative(item, DATABAG_LIMITS)
}

const trimTags = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.slice(0, MAX_TAGS).map(trimTagItem)
  }
  if (isRecord(value)) {
    const result: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value).slice(0, MAX_TAGS)) {
      result[trimString(key, MAX_TAG_KEY_LENGTH)] = trimTagValue(entry)
    }
    return result
  }
  return value
}

const trimHeaderItem = (item: unknown): unknown => {
  if (Array.isArray(item) && item.length === 2 && typeof item[0] === "string") {
    const headerValue: unknown = item[1]
    return [
      trimString(item[0], MAX_TAG_VALUE_LENGTH),
      typeof headerValue === "string"
        ? trimString(headerValue, MAX_DATABAG_STRING_LENGTH)
        : headerValue,
    ] as const
  }
  return trimValueIterative(item, DATABAG_LIMITS)
}

const trimRequestHeaders = (headers: unknown): unknown => {
  if (Array.isArray(headers)) {
    return headers.slice(0, MAX_REQUEST_HEADERS).map(trimHeaderItem)
  }
  if (isRecord(headers)) {
    const result: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(headers).slice(0, MAX_REQUEST_HEADERS)) {
      result[trimString(key, MAX_TAG_VALUE_LENGTH)] =
        typeof entry === "string" ? trimString(entry, MAX_DATABAG_STRING_LENGTH) : entry
    }
    return result
  }
  return headers
}

const trimRequest = (value: unknown): unknown => {
  if (!isRecord(value)) return trimValueIterative(value, DATABAG_LIMITS)
  const result: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (key === "headers") {
      result[key] = trimRequestHeaders(entry)
    } else if (key === "data") {
      const trimmed = trimValueIterative(entry, DATABAG_LIMITS)
      if (trimmed !== undefined) result[key] = trimmed
    } else if (typeof entry === "string") {
      result[key] = trimString(entry, MAX_DATABAG_STRING_LENGTH)
    } else {
      const trimmed = trimValueIterative(entry, DATABAG_LIMITS)
      if (trimmed !== undefined) result[key] = trimmed
    }
  }
  return result
}

const trimContexts = (value: unknown): unknown => {
  if (!isRecord(value)) return value
  const result: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value).slice(0, MAX_DATABAG_ENTRIES)) {
    if (key === "trace") {
      result[key] = entry
      continue
    }
    const trimmed = trimValueIterative(entry, DATABAG_LIMITS)
    if (trimmed !== undefined) result[key] = trimmed
  }
  return result
}

export const trimRaw = (raw: RawEvent): RawEvent => {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (PROTECTED_ROOT_KEYS.has(key)) {
      result[key] = value
    } else if (key === "breadcrumbs") {
      result[key] = trimBreadcrumbs(value)
    } else if (key === "tags") {
      result[key] = trimTags(value)
    } else if (key === "extra") {
      const trimmed = trimValueIterative(value, DATABAG_LIMITS)
      if (trimmed !== undefined) result[key] = trimmed
    } else if (key === "request") {
      result[key] = trimRequest(value)
    } else if (key === "contexts") {
      result[key] = trimContexts(value)
    } else {
      const trimmed = trimValueIterative(value, GENERIC_LIMITS)
      if (trimmed !== undefined) result[key] = trimmed
    }
  }
  return result
}
