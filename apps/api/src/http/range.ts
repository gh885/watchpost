import { InvalidError } from "@watchpost/failure"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Effect } from "effect"

const DEFAULT_RANGE_SECONDS = 86_400

export const resolveRange = Effect.fnUntraced(function* (query: {
  readonly start?: number
  readonly end?: number
}) {
  const now = yield* nowEpochSeconds
  const end = query.end ?? now
  const start = query.start ?? Math.max(0, end - DEFAULT_RANGE_SECONDS)
  if (start > end) return yield* new InvalidError({ detail: "开始时间不能晚于结束时间" })
  return { now, start, end }
})
