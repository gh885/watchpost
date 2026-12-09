import { EventStore } from "@watchpost/eventstore"
import { DateTime, Duration, Effect, Layer, Schedule } from "effect"

const MILLIS_PER_DAY = 86_400_000

const SWEEP_INTERVAL = Duration.hours(1)

export const pruner = (retentionDays: number) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const store = yield* EventStore
      const sweep = Effect.gen(function* () {
        const now = DateTime.toEpochMillis(yield* DateTime.now)
        const before = DateTime.toDate(DateTime.makeUnsafe(now - retentionDays * MILLIS_PER_DAY))
        const removed = yield* store.prune(before)
        if (removed > 0) yield* Effect.logInfo("已清理过期事件正文", { removed })
      })
      yield* sweep.pipe(
        Effect.catchCause((cause) => Effect.logWarning("清理事件正文失败", cause)),
        Effect.repeat(Schedule.spaced(SWEEP_INTERVAL)),
        Effect.forkScoped,
      )
    }),
  )
