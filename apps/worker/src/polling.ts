import type { RecordedAction } from "@watchpost/issues"
import { ActionLog } from "@watchpost/issues/service"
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
  Schedule,
} from "effect"

import { runDeliveryLifecycle, type DeliveryExecution } from "./delivery_lifecycle.ts"

const ACTION_BATCH_SIZE = 100
const DRAIN_TIMEOUT = Duration.seconds(10)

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
  concurrency = 1,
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
    const fibers = yield* Effect.replicateEffect(Effect.forkDetach(loop), concurrency)
    yield* Effect.addFinalizer(() =>
      Effect.gen(function* () {
        yield* Ref.set(stopping, true)
        yield* Deferred.succeed(stopSignal, undefined)
        const completed = yield* Fiber.awaitAll(fibers).pipe(Effect.timeoutOption(DRAIN_TIMEOUT))
        if (Option.isNone(completed)) yield* Fiber.interruptAll(fibers)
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

export const queueConsumer = <D extends DeliveryItem, A, F, E, R, EE = never, ER = never>(config: {
  readonly span: string
  readonly metric: string
  readonly errorMessage: string
  readonly exhaustedMessage: string
  readonly deliveryLogKey: string
  readonly pollMilliseconds: number
  readonly maxAttempts: number
  readonly backoffCapSeconds: number
  readonly concurrency?: number
  readonly claim: Effect.Effect<Option.Option<D>, E, R>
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
}) => {
  const outcomes = Metric.frequency(config.metric)
  const poll = Effect.fn(config.span)(function* (
    waitIdle: (duration: Duration.Input) => Effect.Effect<void>,
  ) {
    const claimed = yield* config.claim
    if (Option.isNone(claimed)) {
      yield* waitIdle(Duration.millis(config.pollMilliseconds))
      return
    }
    const delivery = claimed.value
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
  return runPollLoop(poll, config.errorMessage, config.concurrency)
}
