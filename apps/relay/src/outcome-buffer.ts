import { expandDataCategories, type DataCategory } from "@watchpost/inbox"
import {
  mergeOutcomeDeltas,
  outcomeWriter,
  OutcomeStore,
  type OutcomeBucketDelta,
} from "@watchpost/inbox/db"
import { Database } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { Cause, Duration, Effect, Fiber, Layer, Option, Queue, Semaphore } from "effect"

const FLUSH_THRESHOLD_BUCKETS = 200
const MAX_PENDING_BUCKETS = 10_000

const sumAcceptedIn = (
  deltas: Iterable<OutcomeBucketDelta>,
  projectId: ProjectId,
  start: number,
  end: number,
  allowedCategories: Option.Option<ReadonlySet<DataCategory>>,
): number => {
  let total = 0
  for (const delta of deltas) {
    if (
      delta.projectId === projectId &&
      delta.outcome === "accepted" &&
      delta.bucket >= start &&
      delta.bucket < end &&
      (Option.isNone(allowedCategories) || allowedCategories.value.has(delta.category))
    ) {
      total += delta.quantity
    }
  }
  return total
}

export const bufferedOutcomeStoreLayer = (flushMilliseconds: number) =>
  Layer.effect(
    OutcomeStore,
    Effect.gen(function* () {
      const base = yield* OutcomeStore
      if (flushMilliseconds <= 0) return base

      const database = yield* Database
      const semaphore = yield* Semaphore.make(1)
      let pending = new Map<string, OutcomeBucketDelta>()
      const flushSignals = yield* Queue.sliding<void>(1)

      const flushOnce: Effect.Effect<void> = semaphore.withPermits(1)(
        Effect.uninterruptible(
          Effect.gen(function* () {
            if (pending.size === 0) return
            const batch = [...pending.values()]
            pending = new Map()
            yield* database.transaction(base.recordDeltas(batch)).pipe(
              Effect.catchCause((cause) => {
                const dropped = mergeOutcomeDeltas(pending, batch, MAX_PENDING_BUCKETS)
                return Effect.logWarning(
                  "批量写入 ingest_outcomes 失败，已回填内存缓冲",
                  { buckets: batch.length, dropped },
                  cause,
                )
              }),
            )
          }),
        ),
      )

      const flushLoop = Effect.forever(
        Queue.take(flushSignals).pipe(
          Effect.timeoutOrElse({
            duration: Duration.millis(flushMilliseconds),
            orElse: () => Effect.void,
          }),
          Effect.andThen(
            flushOnce.pipe(
              Effect.catchCauseIf(
                (cause) => !Cause.hasInterrupts(cause),
                (cause) => Effect.logWarning("ingest_outcomes 定时刷盘异常", cause),
              ),
            ),
          ),
        ),
      )

      const worker = yield* Effect.forkScoped(flushLoop)
      yield* Effect.addFinalizer(() =>
        Effect.gen(function* () {
          yield* Fiber.interrupt(worker)
          yield* flushOnce
        }),
      )

      const enqueue = Effect.fnUntraced(function* (deltas: readonly OutcomeBucketDelta[]) {
        const dropped = mergeOutcomeDeltas(pending, deltas, MAX_PENDING_BUCKETS)
        if (dropped > 0) {
          yield* Effect.logWarning("ingest_outcomes 内存缓冲已达上限，丢弃部分新桶", { dropped })
        }
        if (pending.size >= FLUSH_THRESHOLD_BUCKETS) {
          yield* Queue.offer(flushSignals, undefined)
        }
      })

      return OutcomeStore.of({
        ...base,
        ...outcomeWriter(enqueue),
        acceptedCount: Effect.fn("BufferedOutcomeStore.acceptedCount")(
          function* (projectId, start, end, category) {
            const allowed = Option.map(
              category,
              (value): ReadonlySet<DataCategory> => new Set(expandDataCategories([value])),
            )
            return yield* semaphore.withPermits(1)(
              Effect.gen(function* () {
                const persisted = yield* base.acceptedCount(projectId, start, end, category)
                return persisted + sumAcceptedIn(pending.values(), projectId, start, end, allowed)
              }),
            )
          },
        ),
      })
    }),
  )
