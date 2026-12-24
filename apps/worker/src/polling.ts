import type { RecordedAction } from "@watchpost/issues"
import { ActionLog } from "@watchpost/issues/service"
import {
  Cause,
  Deferred,
  Duration,
  Effect,
  Fiber,
  FiberSet,
  Layer,
  Metric,
  Option,
  Ref,
  Schedule,
} from "effect"

import { runDeliveryLifecycle, type DeliveryExecution } from "./delivery-lifecycle.ts"

const ACTION_BATCH_SIZE = 100
const DRAIN_TIMEOUT = Duration.seconds(10)
const MAX_IDLE_BACKOFF_MS = 2000
const IDLE_BACKOFF_MULTIPLIER = 8

export type DeliveryItem = { readonly id: string; readonly attempts: number }

export const periodicTask = <A, E, R>(
  interval: Duration.Input,
  errorMessage: string,
  step: Effect.Effect<A, E, R>,
) =>
  step.pipe(
    Effect.catchCauseIf(
      (cause) => !Cause.hasInterrupts(cause),
      (cause) => Effect.logWarning(errorMessage, cause),
    ),
    Effect.repeat(Schedule.spaced(interval)),
    Effect.forkScoped,
  )

const runPollLoop = <E, R>(
  step: (waitIdle: (duration: Duration.Input) => Effect.Effect<void>) => Effect.Effect<void, E, R>,
  errorMessage: string,
) =>
  Effect.gen(function* () {
    const stopping = yield* Ref.make(false)
    const stopSignal = yield* Deferred.make<void>()
    const waitIdle = (duration: Duration.Input) =>
      Deferred.await(stopSignal).pipe(Effect.timeoutOrElse({ duration, orElse: () => Effect.void }))
    const iteration = step(waitIdle).pipe(
      Effect.catchCauseIf(
        (cause) => !Cause.hasInterrupts(cause),
        (cause) => Effect.logError(errorMessage, cause).pipe(Effect.andThen(waitIdle("1 second"))),
      ),
    )
    const loop: Effect.Effect<void, E, R> = Effect.flatMap(Ref.get(stopping), (stopped) =>
      stopped ? Effect.void : Effect.flatMap(iteration, () => loop),
    )
    const fiber = yield* Effect.forkDetach(loop)
    yield* Effect.addFinalizer(() =>
      Effect.gen(function* () {
        yield* Ref.set(stopping, true)
        yield* Deferred.succeed(stopSignal, undefined)
        const completed = yield* Fiber.await(fiber).pipe(Effect.timeoutOption(DRAIN_TIMEOUT))
        if (Option.isNone(completed)) yield* Fiber.interrupt(fiber)
      }),
    )
  })

export const actionLogConsumer = <E, R>(options: {
  readonly consumerName: string
  readonly span: string
  readonly errorMessage: string
  readonly doneMessage: string
  readonly pollMilliseconds: number
  readonly process: (entries: readonly RecordedAction[]) => Effect.Effect<void, E, R>
  readonly afterAdvance?: (entries: readonly RecordedAction[]) => Effect.Effect<void>
}) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const log = yield* ActionLog
      const drain = Effect.fn(options.span)(function* (
        waitIdle: (duration: Duration.Input) => Effect.Effect<void>,
      ) {
        const cursor = yield* log.cursor(options.consumerName)
        const entries = yield* log.read({ cursor, limit: ACTION_BATCH_SIZE })
        const last = entries.at(-1)
        if (last === undefined) {
          yield* waitIdle(Duration.millis(options.pollMilliseconds))
          return
        }
        yield* options.process(entries)
        yield* log.advance(options.consumerName, last.position)
        if (options.afterAdvance !== undefined) yield* options.afterAdvance(entries)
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
    const outcome = yield* runDeliveryLifecycle({
      policy: {
        attempts: delivery.attempts,
        maxAttempts: config.maxAttempts,
        backoffCapSeconds: config.backoffCapSeconds,
      },
      execute: config.execute(delivery),
      exhaust: config.exhaust(delivery),
      complete: (value) => config.complete(delivery, value),
      fail: (failure, retryAfter) => config.fail(delivery, failure, retryAfter),
    })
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
    const stopping = yield* Ref.make(false)
    const stopSignal = yield* Deferred.make<void>()
    const inFlight = yield* Ref.make(0)
    const idleBackoffMs = yield* Ref.make(config.pollMilliseconds)
    const slotWakeup = yield* Ref.make(yield* Deferred.make<void>())
    const active = yield* FiberSet.make()

    const signalSlot = Effect.gen(function* () {
      const next = yield* Deferred.make<void>()
      const previous = yield* Ref.getAndSet(slotWakeup, next)
      yield* Deferred.succeed(previous, undefined)
    })

    const waitIdle = (duration: Duration.Input) =>
      Deferred.await(stopSignal).pipe(Effect.timeoutOrElse({ duration, orElse: () => Effect.void }))

    const runOne = (delivery: D) =>
      settle(delivery).pipe(
        Effect.catchCauseIf(
          (cause) => !Cause.hasInterrupts(cause),
          (cause) => Effect.logError(config.errorMessage, cause),
        ),
        Effect.ensuring(Ref.update(inFlight, (n) => n - 1).pipe(Effect.andThen(signalSlot))),
      )

    const step = Effect.gen(function* () {
      const waiter = yield* Ref.get(slotWakeup)
      const capacity = concurrency - (yield* Ref.get(inFlight))
      if (capacity <= 0) {
        yield* Effect.raceFirst(Deferred.await(waiter), Deferred.await(stopSignal))
        return
      }
      const batch = yield* config.claim(capacity)
      if (batch.length === 0) {
        const delayMs = yield* Ref.get(idleBackoffMs)
        yield* Ref.set(idleBackoffMs, Math.min(delayMs * 2, maxIdleBackoffMs))
        yield* waitIdle(Duration.millis(delayMs))
        return
      }
      yield* Ref.set(idleBackoffMs, config.pollMilliseconds)
      yield* Ref.update(inFlight, (n) => n + batch.length)
      for (const delivery of batch) {
        yield* FiberSet.run(active, runOne(delivery))
      }
    }).pipe(
      Effect.catchCauseIf(
        (cause) => !Cause.hasInterrupts(cause),
        (cause) =>
          Effect.logError(config.errorMessage, cause).pipe(Effect.andThen(waitIdle("1 second"))),
      ),
    )

    const loop: Effect.Effect<void, E, R | ER> = Effect.flatMap(Ref.get(stopping), (stopped) =>
      stopped ? Effect.void : Effect.flatMap(step, () => loop),
    )
    const feeder = yield* Effect.forkDetach(loop)
    yield* Effect.addFinalizer(() =>
      Effect.gen(function* () {
        yield* Ref.set(stopping, true)
        yield* Deferred.succeed(stopSignal, undefined)
        const feederDone = yield* Fiber.await(feeder).pipe(Effect.timeoutOption(DRAIN_TIMEOUT))
        if (Option.isNone(feederDone)) yield* Fiber.interrupt(feeder)
        const drained = yield* FiberSet.awaitEmpty(active).pipe(Effect.timeoutOption(DRAIN_TIMEOUT))
        if (Option.isNone(drained)) yield* FiberSet.clear(active)
      }),
    )
  })
