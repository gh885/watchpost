import type { Message } from "@watchpost/events/interfaces"
import { Option } from "effect"

import { normalizeValue } from "../value.ts"

export const messageComponents = (
  message: Option.Option<Message>,
): Option.Option<readonly string[]> =>
  Option.flatMap(message, (value) => {
    const text = Option.orElse(Option.fromUndefinedOr(value.template), () =>
      Option.fromUndefinedOr(value.formatted),
    )
    return Option.flatMap(text, (entry) => {
      const normalized = normalizeValue(entry)
      return normalized === "" ? Option.none() : Option.some([normalized] as const)
    })
  })
