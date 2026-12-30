import type { RecordedAction } from "@watchpost/issues"
import { ActionLog } from "@watchpost/issues/service"
import { Database } from "@watchpost/postgres"
import {
  Cause,
  Deferred,
  Duration,
  Effect,
  Fiber,
  Layer,
  Metric,
  Option,
  Ref,
  Result,
  Schedule,
  Stream,
} from "effect"

import { runDeliveryLifecycle, type DeliveryExecution } from "./delivery-lifecycle.ts"

const ACTION_BATCH_SIZE = 100
const DRAIN_TIMEOUT = Duration.seconds(10)
const MAX_IDLE_BACKOFF_MS = 2000
const IDLE_BACKOFF_MULTIPLIER = 8
const periodicFailures = Metric.frequency("background.task.failures")
const actionBatchSize = Metric.histogram("action_log.batch.size", {
  description: "活动流单批消费条数",
  boundaries: [1, 5, 10, 25, 50, 100],
})
const queueDeliveryDuration = Metric.histogram("queue.delivery.duration", {
  description: "队列单个任务结算耗时（毫秒）",
  boundaries: [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000],
})

export type DeliveryItem = { readonly id: string; readonly attempts: number }

export const periodicTask = <A, E, R>(
  interval: Duration.Input,
  errorMessage: string,
  step: Effect.Effect<A, E, R>,
) =>
  step.pipe(
    Effect.catchCauseIf(
      (cause) => !Cause.hasInterrupts(cause),
      (cause) =>
        Effect.logWarning(errorMessage, cause).pipe(
          Effect.andThen(Metric.update(periodicFailures, errorMessage)),
        ),
    ),
    Effect.repeat(Schedule.spaced(interval)),
    Effect.forkScoped,
  )

const forkWithGracefulStop = <E, R>(
  stopSignal: Deferred.Deferred<void>,
  effect: Effect.Effect<void, E, R>,
) =>
  Effect.gen(function* () {
    const fiber = yield* Effect.forkScoped(effect)
    yield* Effect.addFinalizer(() =>
      Effect.gen(function* () {
        yield* Deferred.succeed(stopSignal, undefined)
        const completed = yield* Fiber.await(fiber).pipe(Effect.timeoutOption(DRAIN_TIMEOUT))
        if (Option.isNone(completed)) yield* Fiber.interrupt(fiber)
      }),
    )
  })

const runPollLoop = <E, R>(
  step: (waitIdle: (duration: Duration.Input) => Effect.Effect<void>) => Effect.Effect<void, E, R>,
  errorMessage: string,
) =>
  Effect.gen(function* () {
    const stopSignal = yield* Deferred.make<void>()
    const waitIdle = (duration: Duration.Input) =>
      Deferred.await(stopSignal).pipe(Effect.timeoutOrElse({ duration, orElse: () => Effect.void }))
    const iteration = Effect.flatMap(Deferred.isDone(stopSignal), (stopped) =>
      stopped
        ? Effect.void
        : step(waitIdle).pipe(
            Effect.catchCauseIf(
              (cause) => !Cause.hasInterrupts(cause),
              (cause) =>
                Effect.logError(errorMessage, cause).pipe(Effect.andThen(waitIdle("1 second"))),
            ),
          ),
    )
    const loop = iteration.pipe(
      Effect.repeat(
        Schedule.spaced(Duration.zero).pipe(
          Schedule.while(() => Deferred.isDone(stopSignal).pipe(Effect.map((stopped) => !stopped))),
        ),
      ),
    )
    yield* forkWithGracefulStop(stopSignal, loop)
  })

export const actionLogConsumer = <A, E, R>(options: {
  readonly consumerName: string
  readonly span: string
  readonly errorMessage: string
  readonly doneMessage: string
  readonly pollMilliseconds: number
  readonly process: (entries: readonly RecordedAction[]) => Effect.Effect<A, E, R>
  readonly afterAdvance?: (entries: readonly RecordedAction[], result: A) => Effect.Effect<void>
}) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const log = yield* ActionLog
      const database = yield* Database
      const drain = Effect.fn(options.span)(function* (
        waitIdle: (duration: Duration.Input) => Effect.Effect<void>,
      ) {
        const batch = yield* database.transaction(
          Effect.gen(function* () {
            if (!(yield* log.lockConsumer(options.consumerName))) return Option.none()
            const cursor = yield* log.cursor(options.consumerName)
            const entries = yield* log.read({ cursor, limit: ACTION_BATCH_SIZE })
            const last = entries.at(-1)
            if (last === undefined) return Option.none()
            const result = yield* options.process(entries)
            yield* log.advance(options.consumerName, last.position)
            return Option.some({ entries, last, result })
          }),
        )
        if (Option.isNone(batch)) {
          yield* waitIdle(Duration.millis(options.pollMilliseconds))
          return
        }
        const { entries, last, result } = batch.value
        yield* Metric.update(
          Metric.withAttributes(actionBatchSize, { consumer: options.consumerName }),
          entries.length,
        )
        if (options.afterAdvance !== undefined) yield* options.afterAdvance(entries, result)
        yield* Effect.logDebug(options.doneMessage, {
          count: entries.length,
          position: last.position,
        })
      })
      yield* runPollLoop(drain, options.errorMessage)
    }),
  )

export type QueueConsumerConfig<D extends DeliveryItem, A, F, E, R, EE, ER> = {
  readonly span: string
  readonly metric: string
  readonly errorMessage: string
  readonly exhaustedMessage: string
  readonly deliveryLogKey: string
  readonly pollMilliseconds: number
  readonly maxAttempts: number
  readonly backoffCapSeconds: number
  readonly concurrency?: number
  readonly claim: (limit: number) => Effect.Effect<readonly D[], E, R>
  readonly execute: (delivery: D) => Effect.Effect<DeliveryExecution<A, F>, EE, ER>
  readonly exhaust: (delivery: D) => Effect.Effect<boolean, E, R>
  readonly complete: (delivery: D, value: A) => Effect.Effect<boolean, E, R>
  readonly fail: (
    delivery: D,
    failure: F,
    retryAfter: Option.Option<number>,
  ) => Effect.Effect<boolean, E, R>
  readonly completedMetric: (value: A) => string
  readonly onCompleted: (delivery: D, value: A) => Effect.Effect<void, E, R>
  readonly onExhausted?: (delivery: D) => Effect.Effect<void, E, R>
  readonly onFailed?: (delivery: D, failure: F) => Effect.Effect<void, E, R>
}

const settleDelivery = <D extends DeliveryItem, A, F, E, R, EE, ER>(
  config: QueueConsumerConfig<D, A, F, E, R, EE, ER>,
  outcomes: Metric.Metric<string, Metric.FrequencyState>,
) =>
  Effect.fn(config.span)(function* (delivery: D) {
    const [duration, outcome] = yield* Effect.timed(
      runDeliveryLifecycle({
        policy: {
          attempts: delivery.attempts,
          maxAttempts: config.maxAttempts,
          backoffCapSeconds: config.backoffCapSeconds,
        },
        execute: config.execute(delivery),
        exhaust: config.exhaust(delivery),
        complete: (value) => config.complete(delivery, value),
        fail: (failure, retryAfter) => config.fail(delivery, failure, retryAfter),
      }),
    )
    yield* Metric.update(
      Metric.withAttributes(queueDeliveryDuration, { queue: config.metric }),
      Duration.toMillis(duration),
    )
    if (outcome.kind === "completed") {
      yield* Metric.update(outcomes, config.completedMetric(outcome.value))
      yield* config.onCompleted(delivery, outcome.value)
    } else if (outcome.kind === "exhausted") {
      yield* Effect.logWarning(config.exhaustedMessage, {
        [config.deliveryLogKey]: delivery.id,
        attempts: delivery.attempts,
      })
      if (config.onExhausted !== undefined) yield* config.onExhausted(delivery)
      yield* Metric.update(outcomes, "exhausted")
    } else if (outcome.kind === "retried") {
      yield* Metric.update(outcomes, "retry")
    } else if (outcome.kind === "failed") {
      yield* Metric.update(outcomes, "failed")
      if (config.onFailed !== undefined) yield* config.onFailed(delivery, outcome.failure)
    } else {
      yield* Effect.logDebug("租约已失效", { [config.deliveryLogKey]: delivery.id })
    }
  })

export const queueConsumer = <D extends DeliveryItem, A, F, E, R, EE = never, ER = never>(
  config: QueueConsumerConfig<D, A, F, E, R, EE, ER>,
) =>
  Effect.gen(function* () {
    const concurrency = Math.max(1, config.concurrency ?? 1)
    const maxIdleBackoffMs = Math.min(
      config.pollMilliseconds * IDLE_BACKOFF_MULTIPLIER,
      MAX_IDLE_BACKOFF_MS,
    )
    const outcomes = Metric.frequency(config.metric)
    const settle = settleDelivery(config, outcomes)
    const stopSignal = yield* Deferred.make<void>()
    const idleBackoffMs = yield* Ref.make(config.pollMilliseconds)

    const waitIdle = (duration: Duration.Input) =>
      Deferred.await(stopSignal).pipe(Effect.timeoutOrElse({ duration, orElse: () => Effect.void }))

    const claimOutcome = Effect.gen(function* () {
      if (yield* Deferred.isDone(stopSignal)) return { kind: "stop" } as const
      const batch: readonly D[] = yield* config.claim(1).pipe(
        Effect.catchCauseIf(
          (cause) => !Cause.hasInterrupts(cause),
          (cause) =>
            Effect.logError(config.errorMessage, cause).pipe(
              Effect.andThen(waitIdle("1 second")),
              Effect.as([] as readonly D[]),
            ),
        ),
      )
      const delivery = batch[0]
      if (delivery !== undefined) {
        yield* Ref.set(idleBackoffMs, config.pollMilliseconds)
        return { kind: "delivery", delivery } as const
      }
      const delayMs = yield* Ref.get(idleBackoffMs)
      yield* Ref.set(idleBackoffMs, Math.min(delayMs * 2, maxIdleBackoffMs))
      yield* waitIdle(Duration.millis(delayMs))
      if (yield* Deferred.isDone(stopSignal)) return { kind: "stop" } as const
      return { kind: "idle" } as const
    })

    const deliveries = Stream.fromEffectRepeat(claimOutcome).pipe(
      Stream.takeUntil((outcome) => outcome.kind === "stop"),
      Stream.filterMap((outcome) =>
        outcome.kind === "delivery" ? Result.succeed(outcome.delivery) : Result.fail(undefined),
      ),
    )

    const worker = deliveries.pipe(
      Stream.mapEffect(
        (delivery) =>
          settle(delivery).pipe(
            Effect.catchCauseIf(
              (cause) => !Cause.hasInterrupts(cause),
              (cause) => Effect.logError(config.errorMessage, cause),
            ),
          ),
        { concurrency },
      ),
      Stream.runDrain,
    )

    yield* forkWithGracefulStop(stopSignal, worker)
  })
