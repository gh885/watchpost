import { Option, Schema } from "effect"

import type { Event, Exception, Frame, Message } from "./model.ts"

export const GROUPING_STRATEGY = "stacktrace:2026-12-03"
export const GROUPING_SOURCE_VALUES = ["default", "custom", "hybrid"] as const
export const GroupingSourceSchema = Schema.Literals(GROUPING_SOURCE_VALUES)
export type GroupingSource = typeof GroupingSourceSchema.Type

export const GroupingResultSchema = Schema.Struct({
  strategy: Schema.Literal(GROUPING_STRATEGY),
  source: GroupingSourceSchema,
  components: Schema.Array(Schema.String),
})

export type GroupingResult = typeof GroupingResultSchema.Type

const MAX_VALUE_LENGTH = 200

const PLACEHOLDERS: readonly (readonly [RegExp, string])[] = [
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/giu, "<uuid>"],
  [/https?:\/\/\S+/giu, "<url>"],
  [/"[^"]*"|'[^']*'|`[^`]*`/gu, "<str>"],
  [/\b0x[0-9a-f]+\b/giu, "<hex>"],
  [/\b[0-9a-f]{8,}\b/giu, "<hex>"],
  [/\b\d+(?:\.\d+)?\b/gu, "<num>"],
]

const normalizeValue = (text: string): string =>
  PLACEHOLDERS.reduce(
    (current, [pattern, placeholder]) => current.replaceAll(pattern, placeholder),
    text,
  )
    .trim()
    .replaceAll(/\s+/gu, " ")
    .slice(0, MAX_VALUE_LENGTH)

const frameComponents = (frames: readonly Frame[]): readonly string[] => {
  const inApp = frames.filter((frame) => frame.in_app === true)
  return (inApp.length === 0 ? frames : inApp)
    .slice(-3)
    .map((frame) =>
      JSON.stringify([frame.filename ?? frame.abs_path ?? null, frame.function ?? null]),
    )
}

const exceptionComponents = (
  exception: Option.Option<Exception>,
): Option.Option<readonly string[]> =>
  Option.flatMap(exception, (value) =>
    value.values.length === 0
      ? Option.none()
      : Option.some(
          value.values.map((entry) => {
            const frames = entry.stacktrace ? frameComponents(entry.stacktrace.frames) : []
            return JSON.stringify([
              entry.type ?? null,
              frames.length > 0
                ? ["stacktrace", ...frames]
                : ["value", normalizeValue(entry.value ?? "<unlabeled>")],
            ])
          }),
        ),
  )

const messageComponents = (message: Option.Option<Message>): Option.Option<readonly string[]> =>
  Option.flatMap(message, (value) => {
    const text = value.template ?? value.formatted
    if (text === undefined) return Option.none()
    const normalized = normalizeValue(text)
    return normalized === "" ? Option.none() : Option.some([normalized])
  })

const isDefault = (value: string): boolean => /^\{\{\s*default\s*\}\}$/u.test(value)

export const getGrouping = (event: Event): GroupingResult => {
  const exception = exceptionComponents(Option.fromUndefinedOr(event.exception))
  const message = messageComponents(Option.fromUndefinedOr(event.message))
  const defaults = [
    event.type,
    Option.isSome(exception) ? "exception" : "message",
    ...Option.getOrElse(
      Option.orElse(exception, () => message),
      () => ["<unlabeled>"] as const,
    ),
  ]
  const custom = Option.getOrElse(Option.fromUndefinedOr(event.fingerprint), () => [])
  const strategy = GROUPING_STRATEGY
  if (custom.length === 0) {
    return { strategy, source: "default", components: defaults }
  }
  if (!custom.some(isDefault)) return { strategy, source: "custom", components: [...custom] }
  return {
    strategy,
    source: "hybrid",
    components: custom.map((value) =>
      isDefault(value)
        ? JSON.stringify(["default", ...defaults])
        : JSON.stringify(["literal", value]),
    ),
  }
}
