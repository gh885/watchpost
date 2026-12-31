import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Effect } from "effect"

const DEFAULT_RANGE_SECONDS = 86_400

export const resolveRange = Effect.fnUntraced(function* (query: {
  readonly start?: number
  readonly end?: number
}) {
  const now = yield* nowEpochSeconds
  const end = query.end ?? now
  return { now, start: query.start ?? end - DEFAULT_RANGE_SECONDS, end }
})
