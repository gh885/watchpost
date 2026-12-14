import { GROUPING_STRATEGY, GroupingSourceSchema, type Event } from "@watchpost/events/interfaces"
import { Option, Schema } from "effect"

import { exceptionComponents } from "./components/exception.ts"
import { messageComponents } from "./components/message.ts"

export const GroupingResultSchema = Schema.Struct({
  strategy: Schema.Literal(GROUPING_STRATEGY),
  source: GroupingSourceSchema,
  components: Schema.Array(Schema.String),
})

export type GroupingResult = typeof GroupingResultSchema.Type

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
  const custom = Option.filter(
    Option.fromUndefinedOr(event.fingerprint),
    (value) => value.length > 0,
  )
  const strategy = GROUPING_STRATEGY
  if (Option.isNone(custom)) return { strategy, source: "default", components: defaults }
  if (!custom.value.some(isDefault))
    return { strategy, source: "custom", components: [...custom.value] }
  return {
    strategy,
    source: "hybrid",
    components: custom.value.map((value) =>
      isDefault(value)
        ? JSON.stringify(["default", ...defaults])
        : JSON.stringify(["literal", value]),
    ),
  }
}
