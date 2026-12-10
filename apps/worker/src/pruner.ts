import { EventStore } from "@watchpost/eventstore"
import { IngestQueue } from "@watchpost/inbox"
import { DateTime, Duration, Effect, Layer, Schedule } from "effect"

const MILLIS_PER_DAY = 86_400_000

const SWEEP_INTERVAL = Duration.hours(1)

export const pruner = (nodeRetentionDays: number, inboxRetentionDays: number) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const store = yield* EventStore
      const inbox = yield* IngestQueue
      const sweep = Effect.gen(function* () {
        const now = DateTime.toEpochMillis(yield* DateTime.now)
        const nodeBefore = DateTime.toDate(
          DateTime.makeUnsafe(now - nodeRetentionDays * MILLIS_PER_DAY),
        )
        const inboxBefore = DateTime.toDate(
          DateTime.makeUnsafe(now - inboxRetentionDays * MILLIS_PER_DAY),
        )
        const removedNodes = yield* store.prune(nodeBefore)
        if (removedNodes > 0) yield* Effect.logInfo("已清理过期事件正文", { removed: removedNodes })
        const removedInbox = yield* inbox.prune(inboxBefore)
        if (removedInbox > 0)
          yield* Effect.logInfo("已清理过期 Inbox 记录", { removed: removedInbox })
      })
      yield* sweep.pipe(
        Effect.catchCause((cause) => Effect.logWarning("清理过期数据失败", cause)),
        Effect.repeat(Schedule.spaced(SWEEP_INTERVAL)),
        Effect.forkScoped,
      )
    }),
  )
