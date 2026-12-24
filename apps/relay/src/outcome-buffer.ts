import {
  expandDataCategories,
  outcomeBucketOf,
  type DataCategory,
  type Outcome,
} from "@watchpost/inbox"
import { OutcomeStore, type OutcomeBucketDelta } from "@watchpost/inbox/service"
import { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Cause, Deferred, Duration, Effect, Fiber, Layer, Option, Ref, Semaphore } from "effect"

const FLUSH_THRESHOLD_BUCKETS = 200
const MAX_PENDING_BUCKETS = 10_000

type MutableDelta = {
  readonly projectId: ProjectId
  readonly bucket: number
  readonly category: DataCategory
  readonly outcome: Outcome
  readonly reason: Option.Option<string>
  quantity: number
}

const deltaKeyOf = (delta: OutcomeBucketDelta): string =>
  `${delta.projectId}\u0000${String(delta.bucket)}\u0000${delta.category}\u0000${delta.outcome}\u0000${Option.getOrElse(delta.reason, () => "")}`

const mergeIntoPending = (
  pending: Map<string, MutableDelta>,
  deltas: readonly OutcomeBucketDelta[],
): number => {
  let dropped = 0
  for (const delta of deltas) {
    if (delta.quantity <= 0) continue
    const normalized: OutcomeBucketDelta = {
      ...delta,
      bucket: outcomeBucketOf(delta.bucket),
    }
    const key = deltaKeyOf(normalized)
    const existing = pending.get(key)
    if (existing !== undefined) {
      existing.quantity += normalized.quantity
      continue
    }
    if (pending.size >= MAX_PENDING_BUCKETS) {
      dropped += 1
      continue
    }
    pending.set(key, { ...normalized })
  }
  return dropped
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
      const pending = new Map<string, MutableDelta>()
      let inFlight: readonly OutcomeBucketDelta[] = []
      const signalRef = yield* Ref.make(yield* Deferred.make<void>())

      const notifyFlush = Effect.flatMap(Ref.get(signalRef), (signal) =>
        Effect.asVoid(Deferred.succeed(signal, undefined)),
      )

      const flushOnce: Effect.Effect<void> = semaphore.withPermits(1)(
        Effect.uninterruptible(
          Effect.gen(function* () {
            if (pending.size === 0) return
            const batch: readonly OutcomeBucketDelta[] = [...pending.values()]
            pending.clear()
            inFlight = batch
            yield* base.recordDeltas(batch).pipe(
              Effect.provideService(Db, db),
              Effect.tap(() =>
                Effect.sync(() => {
                  inFlight = []
                }),
              ),
              Effect.catchCause((cause) =>
                Effect.gen(function* () {
                  inFlight = []
                  const dropped = mergeIntoPending(pending, batch)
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
        Effect.gen(function* () {
          const signal = yield* Ref.get(signalRef)
          yield* Effect.timeoutOption(Deferred.await(signal), Duration.millis(flushMilliseconds))
          yield* Ref.set(signalRef, yield* Deferred.make<void>())
          yield* flushOnce
        }).pipe(
          Effect.catchCauseIf(
            (cause) => !Cause.hasInterrupts(cause),
            (cause) => Effect.logWarning("ingest_outcomes 定时刷盘异常", cause),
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
        const dropped = mergeIntoPending(pending, deltas)
        if (dropped > 0) {
          yield* Effect.logWarning("ingest_outcomes 内存缓冲已达上限，丢弃部分新桶", { dropped })
        }
        if (pending.size >= FLUSH_THRESHOLD_BUCKETS) yield* notifyFlush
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
            const persisted = yield* base.acceptedCount(projectId, start, end, category)
            const allowed = Option.map(
              category,
              (value): ReadonlySet<DataCategory> => new Set(expandDataCategories([value])),
            )
            return (
              persisted +
              sumAcceptedIn(pending.values(), projectId, start, end, allowed) +
              sumAcceptedIn(inFlight, projectId, start, end, allowed)
            )
          },
        ),
      })
    }),
  )
