import {
  expandDataCategories,
  outcomeBucketOf,
  type DataCategory,
  type Outcome,
} from "@watchpost/inbox"
import { OutcomeStore, type OutcomeBucketDelta } from "@watchpost/inbox/service"
import { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Cause, Duration, Effect, Fiber, Layer, Option, Queue, Ref, Semaphore } from "effect"

const FLUSH_THRESHOLD_BUCKETS = 200
const MAX_PENDING_BUCKETS = 10_000

type PendingDelta = {
  readonly projectId: ProjectId
  readonly bucket: number
  readonly category: DataCategory
  readonly outcome: Outcome
  readonly reason: Option.Option<string>
  readonly quantity: number
}

const deltaKeyOf = (delta: OutcomeBucketDelta): string =>
  `${delta.projectId}\u0000${String(delta.bucket)}\u0000${delta.category}\u0000${delta.outcome}\u0000${Option.getOrElse(delta.reason, () => "")}`

const mergeIntoPending = (
  pending: ReadonlyMap<string, PendingDelta>,
  deltas: readonly OutcomeBucketDelta[],
): readonly [Map<string, PendingDelta>, number] => {
  const next = new Map(pending)
  let dropped = 0
  for (const delta of deltas) {
    if (delta.quantity <= 0) continue
    const normalized: OutcomeBucketDelta = {
      ...delta,
      bucket: outcomeBucketOf(delta.bucket),
    }
    const key = deltaKeyOf(normalized)
    const existing = next.get(key)
    if (existing !== undefined) {
      next.set(key, { ...existing, quantity: existing.quantity + normalized.quantity })
      continue
    }
    if (next.size >= MAX_PENDING_BUCKETS) {
      dropped += 1
      continue
    }
    next.set(key, { ...normalized })
  }
  return [next, dropped]
}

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

      const db = yield* Db
      const semaphore = yield* Semaphore.make(1)
      const pending = yield* Ref.make<ReadonlyMap<string, PendingDelta>>(new Map())
      const flushSignals = yield* Queue.sliding<void>(1)

      const flushOnce: Effect.Effect<void> = semaphore.withPermits(1)(
        Effect.uninterruptible(
          Effect.gen(function* () {
            const batchMap = yield* Ref.getAndSet(pending, new Map())
            if (batchMap.size === 0) return
            const batch: readonly OutcomeBucketDelta[] = [...batchMap.values()]
            yield* base.recordDeltas(batch).pipe(
              Effect.provideService(Db, db),
              Effect.catchCause((cause) =>
                Effect.gen(function* () {
                  const dropped = yield* Ref.modify(pending, (current) => {
                    const [next, droppedCount] = mergeIntoPending(current, batch)
                    return [droppedCount, next]
                  })
                  yield* Effect.logWarning(
                    "批量写入 ingest_outcomes 失败，已回填内存缓冲",
                    { buckets: batch.length, dropped },
                    cause,
                  )
                }),
              ),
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
        const merged = yield* Ref.modify(pending, (current) => {
          const [next, droppedCount] = mergeIntoPending(current, deltas)
          return [{ dropped: droppedCount, size: next.size }, next]
        })
        if (merged.dropped > 0) {
          yield* Effect.logWarning("ingest_outcomes 内存缓冲已达上限，丢弃部分新桶", {
            dropped: merged.dropped,
          })
        }
        if (merged.size >= FLUSH_THRESHOLD_BUCKETS) {
          yield* Queue.offer(flushSignals, undefined)
        }
      })

      return OutcomeStore.of({
        ...base,
        record: Effect.fn("BufferedOutcomeStore.record")(
          function* (projectId, receivedAt, outcomes) {
            if (outcomes.length === 0) return
            const bucket = outcomeBucketOf(receivedAt)
            yield* enqueue(
              outcomes.map((outcome) => ({
                projectId,
                bucket,
                category: outcome.category,
                outcome: outcome.outcome,
                reason: outcome.reason,
                quantity: outcome.quantity,
              })),
            )
          },
        ),
        recordDeltas: Effect.fn("BufferedOutcomeStore.recordDeltas")(function* (deltas) {
          if (deltas.length === 0) return
          yield* enqueue(deltas)
        }),
        acceptedCount: Effect.fn("BufferedOutcomeStore.acceptedCount")(
          function* (projectId, start, end, category) {
            const allowed = Option.map(
              category,
              (value): ReadonlySet<DataCategory> => new Set(expandDataCategories([value])),
            )
            return yield* semaphore.withPermits(1)(
              Effect.gen(function* () {
                const persisted = yield* base.acceptedCount(projectId, start, end, category)
                const buffered = yield* Ref.get(pending)
                return persisted + sumAcceptedIn(buffered.values(), projectId, start, end, allowed)
              }),
            )
          },
        ),
      })
    }),
  )
