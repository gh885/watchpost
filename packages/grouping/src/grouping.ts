import type { Event } from "@watchpost/interfaces"
import { Schema } from "effect"
import { exceptionComponents } from "./components/exception.ts"
import { messageComponents } from "./components/message.ts"

export const GROUPING_STRATEGY = "stacktrace:2026-12-03"

export const GROUPING_SOURCE_VALUES = ["default", "custom", "hybrid"] as const

export const GroupingResultSchema = Schema.Struct({
  strategy: Schema.Literal(GROUPING_STRATEGY),
  source: Schema.Literals(GROUPING_SOURCE_VALUES),
  components: Schema.Array(Schema.String),
})

export type GroupingResult = typeof GroupingResultSchema.Type

const isDefault = (value: string): boolean => /^\{\{\s*default\s*\}\}$/u.test(value)

export const getGrouping = (event: Event): GroupingResult => {
  const exception = exceptionComponents(event.exception)
  const message = messageComponents(event.message)
  const defaults = [
    event.type,
    exception === undefined ? "message" : "exception",
    ...(exception ?? message ?? ["<unlabeled>"]),
  ]
  const custom = event.fingerprint
  const strategy = GROUPING_STRATEGY
  if (custom === undefined || custom.length === 0)
    return { strategy, source: "default", components: defaults }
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
