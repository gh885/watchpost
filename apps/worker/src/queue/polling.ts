import type { ActionConsumer, RecordedAction } from "@watchpost/issues"
import { ActionLog } from "@watchpost/issues/db"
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
  Schedule,
  Stream,
} from "effect"

import { runDeliveryLifecycle, type DeliveryExecution } from "./delivery-lifecycle.ts"

const ACTION_BATCH_SIZE = 100
const DRAIN_TIMEOUT = Duration.seconds(10)
const IDLE_ERROR_BACKOFF = Duration.seconds(1)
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

type PollControl = {
  readonly isStopped: () => Effect.Effect<boolean>
  readonly waitIdle: (duration: Duration.Input) => Effect.Effect<void>
}

const runPollLoop = <E, R>(
  errorMessage: string,
  step: (control: PollControl) => Effect.Effect<void, E, R>,
) =>
  Effect.gen(function* () {
    const stopSignal = yield* Deferred.make<void>()
    const control: PollControl = {
      isStopped: () => Deferred.isDone(stopSignal),
      waitIdle: (duration) =>
        Deferred.await(stopSignal).pipe(
          Effect.timeoutOrElse({ duration, orElse: () => Effect.void }),
        ),
    }
    const iteration = Effect.gen(function* () {
      if (yield* control.isStopped()) return false
      yield* step(control).pipe(
        Effect.catchCauseIf(
          (cause) => !Cause.hasInterrupts(cause),
          (cause) =>
            Effect.logError(errorMessage, cause).pipe(
              Effect.andThen(control.waitIdle(IDLE_ERROR_BACKOFF)),
            ),
        ),
      )
      return !(yield* control.isStopped())
    })
    const loop = Stream.fromEffectRepeat(iteration).pipe(
      Stream.takeWhile((keepGoing) => keepGoing),
      Stream.runDrain,
    )
    yield* forkWithGracefulStop(stopSignal, loop)
  })

export const actionLogConsumer = <A, E, R>(options: {
  readonly consumerName: ActionConsumer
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
      yield* runPollLoop(options.errorMessage, ({ waitIdle }) => drain(waitIdle))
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

    yield* runPollLoop(config.errorMessage, ({ isStopped, waitIdle }) => {
      const batches = Stream.unfold(0, (idleAttempt) =>
        Effect.gen(function* () {
          if (yield* isStopped()) return undefined
          const batch = yield* config.claim(concurrency)
          if (batch.length > 0) return [batch, 0] as const
          const delayMs = Math.min(config.pollMilliseconds * 2 ** idleAttempt, maxIdleBackoffMs)
          yield* waitIdle(Duration.millis(delayMs))
          if (yield* isStopped()) return undefined
          return [[] as readonly D[], idleAttempt + 1] as const
        }),
      )
      return batches.pipe(
        Stream.filter((batch) => batch.length > 0),
        Stream.mapEffect((batch) =>
          Effect.forEach(
            batch,
            (delivery) =>
              settle(delivery).pipe(
                Effect.catchCauseIf(
                  (cause) => !Cause.hasInterrupts(cause),
                  (cause) => Effect.logError(config.errorMessage, cause),
                ),
              ),
            { concurrency, discard: true },
          ),
        ),
        Stream.runDrain,
      )
    })
  })
