import type { Frame } from "@watchpost/events/interfaces"
import { Option } from "effect"

export const frameComponents = (frames: readonly Frame[]): readonly string[] => {
  const inApp = frames.filter((frame) => frame.in_app === true)
  const selected = (inApp.length === 0 ? frames : inApp).slice(-3)
  return selected.map((frame) =>
    JSON.stringify([
      Option.getOrNull(
        Option.orElse(Option.fromUndefinedOr(frame.filename), () =>
          Option.fromUndefinedOr(frame.abs_path),
        ),
      ),
      Option.getOrNull(Option.fromUndefinedOr(frame.function)),
    ]),
  )
}
