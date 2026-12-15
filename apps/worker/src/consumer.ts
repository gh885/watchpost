import {
  DefectError,
  failureFromRecord,
  FailureSchema,
  type Failure,
  type FailureCode,
} from "@watchpost/failure"
import {
  IngestQueue,
  OutcomeStore,
  type Delivery,
  type OutcomeRecord,
} from "@watchpost/inbox/service"
import { Cause, DateTime, Duration, Effect, Layer, Metric, Option, Schedule, Schema } from "effect"

import { runDeliveryLifecycle, type DeliveryExecution } from "./delivery_lifecycle.ts"
import { EventManager, type SaveResult } from "./event_manager.ts"

const DEFECT_FAILURE: Failure = new DefectError()

const RETRYABLE = {
  Unauthenticated: false,
  Denied: false,
  Invalid: false,
  TooLarge: false,
  NotFound: false,
  Corrupt: false,
  Unavailable: true,
  TimeoutError: true,
  Defect: false,
} as const satisfies Record<FailureCode, boolean>

const retryable = (code: FailureCode): boolean => RETRYABLE[code]

const failureOf = (error: unknown): Failure =>
  Option.match(Schema.decodeUnknownOption(FailureSchema)(error), {
    onNone: () => DEFECT_FAILURE,
    onSome: failureFromRecord,
  })

const LEASE_TIMEOUT_RATIO = 0.8

export const consumer = (options: {
  readonly concurrency: number
  readonly leaseSeconds: number
  readonly maxAttempts: number
  readonly pollMilliseconds: number
  readonly retryBackoffCapSeconds: number
}) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const queue = yield* IngestQueue
      const recorded = yield* OutcomeStore
      const manager = yield* EventManager
      const outcomes = Metric.frequency("ingest.processing.outcomes")

      const recordFailure = Effect.fnUntraced(function* (delivery: Delivery, code: string) {
        const receivedAt = DateTime.toEpochMillis(yield* DateTime.now) / 1000
        const record: OutcomeRecord = {
          eventId: Option.some(delivery.payload.event.event.event_id),
          category: "error",
          outcome: "invalid",
          reason: Option.some(code),
          quantity: 1,
        }
        yield* recorded
          .record(delivery.payload.event.project_id, receivedAt, [record])
          .pipe(Effect.ignore)
      })

      const execute = Effect.fn("ingest.processEvent")(function* (
        delivery: Delivery,
      ): Effect.fn.Return<DeliveryExecution<SaveResult, Failure>> {
        return yield* manager
          .save(delivery.payload.event, {
            receivedAt: delivery.payload.receivedAt,
            configRevision: delivery.payload.configRevision,
            projectRoot: Option.fromUndefinedOr(delivery.payload.projectRoot),
            complete: Option.some(queue.complete(delivery)),
          })
          .pipe(
            Effect.map((value): DeliveryExecution<SaveResult, Failure> => ({
              kind: "succeeded",
              value,
            })),
            Effect.timeout(Duration.seconds(options.leaseSeconds * LEASE_TIMEOUT_RATIO)),
            Effect.catchCause((cause) => {
              if (Cause.hasInterrupts(cause)) return Effect.interrupt
              return Effect.gen(function* () {
                const failure = Option.match(Cause.findErrorOption(cause), {
                  onNone: () => DEFECT_FAILURE,
                  onSome: failureOf,
                })
                yield* Effect.logError(
                  "事件处理失败",
                  { deliveryId: delivery.id, attempts: delivery.attempts, failure },
                  cause,
                )
                return {
                  kind: "failed",
                  failure,
                  retryable: retryable(failure.code),
                } satisfies DeliveryExecution<SaveResult, Failure>
              })
            }),
          )
      })

      const poll = Effect.fn("ingest.consume")(function* () {
        const claimed = yield* queue.claim(options.leaseSeconds)
        if (Option.isNone(claimed)) {
          yield* Effect.sleep(Duration.millis(options.pollMilliseconds))
          return
        }
        const delivery = claimed.value
        const outcome = yield* runDeliveryLifecycle({
          policy: {
            attempts: delivery.attempts,
            maxAttempts: options.maxAttempts,
            backoffCapSeconds: options.retryBackoffCapSeconds,
          },
          execute: execute(delivery),
          exhaust: queue.exhaust(delivery),
          complete: () => Effect.succeed(true),
          fail: (failure, retryAfter) => queue.fail(delivery, { failure, retryAfter }),
        })
        switch (outcome.kind) {
          case "completed":
            yield* Metric.update(outcomes, outcome.value.kind)
            yield* Effect.logDebug("事件处理完成", outcome.value)
            return
          case "exhausted":
            yield* Effect.logWarning("事件重试耗尽", {
              deliveryId: delivery.id,
              attempts: delivery.attempts,
            })
            yield* recordFailure(delivery, "attempts_exhausted")
            yield* Metric.update(outcomes, "exhausted")
            return
          case "retried":
            yield* Metric.update(outcomes, "retry")
            return
          case "failed":
            yield* Metric.update(outcomes, "failed")
            yield* recordFailure(delivery, outcome.failure.code)
            return
          case "lease_lost":
            yield* Effect.logDebug("租约已失效", { deliveryId: delivery.id })
            return
        }
      })

      const loop = poll().pipe(
        Effect.catchCauseIf(
          (cause) => !Cause.hasInterrupts(cause),
          (cause) =>
            Effect.logError("消费循环失败", cause).pipe(Effect.andThen(Effect.sleep("1 second"))),
        ),
        Effect.repeat(Schedule.forever),
      )
      yield* Effect.forEach(
        Array.from({ length: options.concurrency }),
        () => Effect.forkScoped(loop),
        { concurrency: 1 },
      )
    }),
  )
