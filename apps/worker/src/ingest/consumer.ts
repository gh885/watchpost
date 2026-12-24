import { categoryOfEventType, type EventTopic } from "@watchpost/inbox"
import { IngestQueue, OutcomeStore, singleOutcome, type Delivery } from "@watchpost/inbox/service"
import { EventManager } from "@watchpost/ingest"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Effect, Layer, Option } from "effect"

import { queueConsumer } from "../polling.ts"
import { runWithLeaseTimeout } from "./failure.ts"

export type EventConsumerOptions = {
  readonly concurrency: number
  readonly leaseSeconds: number
  readonly maxAttempts: number
  readonly pollMilliseconds: number
  readonly retryBackoffCapSeconds: number
}

export const eventConsumer = (topic: EventTopic, options: EventConsumerOptions) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const queue = yield* IngestQueue
      const recorded = yield* OutcomeStore
      const manager = yield* EventManager

      const recordFailure = Effect.fnUntraced(function* (delivery: Delivery, code: string) {
        const receivedAt = yield* nowEpochSeconds
        yield* recorded
          .record(delivery.payload.event.project_id, receivedAt, [
            singleOutcome({
              eventId: Option.some(delivery.payload.event.event.event_id),
              category: categoryOfEventType(delivery.payload.event.event.type),
              outcome: "invalid",
              reason: Option.some(code),
            }),
          ])
          .pipe(Effect.ignore)
      })

      const execute = Effect.fn(`ingest.${topic}.processEvent`)(function* (delivery: Delivery) {
        const { event, receivedAt, configRevision, projectRoot } = delivery.payload
        return yield* runWithLeaseTimeout(
          manager.save(event, {
            receivedAt,
            configRevision,
            projectRoot: Option.fromUndefinedOr(projectRoot),
            complete: Option.some(queue.complete(topic, delivery)),
          }),
          {
            leaseSeconds: options.leaseSeconds,
            timeoutReason: "事件处理超时",
            errorMessage: "事件处理失败",
            logContext: { topic, deliveryId: delivery.id, attempts: delivery.attempts },
          },
        )
      })

      yield* queueConsumer({
        span: `ingest.${topic}.consume`,
        metric: `ingest.${topic}.processing.outcomes`,
        errorMessage: "消费循环失败",
        exhaustedMessage: "事件重试耗尽",
        deliveryLogKey: "deliveryId",
        pollMilliseconds: options.pollMilliseconds,
        maxAttempts: options.maxAttempts,
        backoffCapSeconds: options.retryBackoffCapSeconds,
        concurrency: options.concurrency,
        claim: (limit) => queue.claim(topic, options.leaseSeconds, limit),
        execute,
        exhaust: (delivery) => queue.exhaust(topic, delivery),
        complete: (_, value) => Effect.succeed(value.kind !== "lease_lost"),
        fail: (delivery, failure, retryAfter) =>
          queue.fail(topic, delivery, { failure, retryAfter }),
        completedMetric: (value) => value.kind,
        onCompleted: (_, value) => Effect.logDebug("事件处理完成", { topic, ...value }),
        onExhausted: (delivery) => recordFailure(delivery, "attempts_exhausted"),
        onFailed: (delivery, failure) => recordFailure(delivery, failure.code),
      })
    }),
  )
