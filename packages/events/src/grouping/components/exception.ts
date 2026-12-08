import type { Exception } from "@watchpost/events/interfaces"
import { Option } from "effect"
import { normalizeValue } from "../value.ts"
import { frameComponents } from "./frames.ts"

export const exceptionComponents = (
  exception: Option.Option<Exception>,
): Option.Option<readonly string[]> =>
  Option.flatMap(exception, (value) => {
    if (value.values.length === 0) return Option.none()
    return Option.some(
      value.values.map((entry) => {
        const frames = Option.match(Option.fromUndefinedOr(entry.stacktrace), {
          onNone: () => [],
          onSome: (trace) => frameComponents(trace.frames),
        })
        return JSON.stringify([
          Option.getOrNull(Option.fromUndefinedOr(entry.type)),
          frames.length > 0
            ? ["stacktrace", ...frames]
            : [
                "value",
                normalizeValue(
                  Option.getOrElse(Option.fromUndefinedOr(entry.value), () => "<unlabeled>"),
                ),
              ],
        ])
      }),
    )
  })
