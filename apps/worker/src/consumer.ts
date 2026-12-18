import {
  DefectError,
  failureFromRecord,
  FailureSchema,
  type Failure,
  type FailureCode,
} from "@watchpost/failure"
import { IngestQueue, OutcomeStore, type Delivery } from "@watchpost/inbox/service"
import { Cause, DateTime, Duration, Effect, Layer, Option, Schema } from "effect"

import type { DeliveryExecution } from "./delivery_lifecycle.ts"
import { EventManager, type SaveResult } from "./event_manager.ts"
import { queueConsumer } from "./polling.ts"

const DEFECT_FAILURE: Failure = new DefectError()
const RETRYABLE: Record<FailureCode, boolean> = {
  Unauthenticated: false,
  Denied: false,
  Invalid: false,
  TooLarge: false,
  NotFound: false,
  Corrupt: false,
  Unavailable: true,
  TimeoutError: true,
  Defect: false,
}
const LEASE_TIMEOUT_RATIO = 0.8

const decodeFailure = Schema.decodeUnknownOption(FailureSchema)
const failureOf = (error: unknown): Failure =>
  Option.getOrElse(Option.map(decodeFailure(error), failureFromRecord), () => DEFECT_FAILURE)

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

      const recordFailure = Effect.fnUntraced(function* (delivery: Delivery, code: string) {
        const receivedAt = DateTime.toEpochMillis(yield* DateTime.now) / 1000
        const category =
          delivery.payload.event.event.type === "transaction" ? "transaction" : "error"
        yield* recorded
          .record(delivery.payload.event.project_id, receivedAt, [
            {
              eventId: Option.some(delivery.payload.event.event.event_id),
              category,
              outcome: "invalid",
              reason: Option.some(code),
              quantity: 1,
            },
          ])
          .pipe(Effect.ignore)
      })

      const execute = Effect.fn("ingest.processEvent")(function* (
        delivery: Delivery,
      ): Effect.fn.Return<DeliveryExecution<SaveResult, Failure>> {
        const { event, receivedAt, configRevision, projectRoot } = delivery.payload
        return yield* manager
          .save(event, {
            receivedAt,
            configRevision,
            projectRoot: Option.fromUndefinedOr(projectRoot),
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
              const failure = Option.getOrElse(
                Option.map(Cause.findErrorOption(cause), failureOf),
                () => DEFECT_FAILURE,
              )
              return Effect.logError(
                "事件处理失败",
                { deliveryId: delivery.id, attempts: delivery.attempts, failure },
                cause,
              ).pipe(
                Effect.as<DeliveryExecution<SaveResult, Failure>>({
                  kind: "failed",
                  failure,
                  retryable: RETRYABLE[failure.code],
                }),
              )
            }),
          )
      })

      yield* queueConsumer({
        span: "ingest.consume",
        metric: "ingest.processing.outcomes",
        errorMessage: "消费循环失败",
        exhaustedMessage: "事件重试耗尽",
        deliveryLogKey: "deliveryId",
        pollMilliseconds: options.pollMilliseconds,
        maxAttempts: options.maxAttempts,
        backoffCapSeconds: options.retryBackoffCapSeconds,
        concurrency: options.concurrency,
        claim: queue.claim(options.leaseSeconds),
        execute,
        exhaust: queue.exhaust,
        complete: () => Effect.succeed(true),
        fail: (delivery, failure, retryAfter) => queue.fail(delivery, { failure, retryAfter }),
        completedMetric: (value) => value.kind,
        onCompleted: (_, value) => Effect.logDebug("事件处理完成", value),
        onExhausted: (delivery) => recordFailure(delivery, "attempts_exhausted"),
        onFailed: (delivery, failure) => recordFailure(delivery, failure.code),
      })
    }),
  )
