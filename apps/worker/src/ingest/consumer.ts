import { TimeoutError } from "@watchpost/failure"
import { categoryOfEventType, type EventTopic } from "@watchpost/inbox"
import { IngestQueue, OutcomeStore, type Delivery } from "@watchpost/inbox/db"
import { EventManager } from "@watchpost/ingest"
import { Effect, Layer, Option } from "effect"

import { queueConsumer } from "../queue/polling.ts"
import { runIngest } from "./failure.ts"
import type { IngestConsumerOptions } from "./options.ts"
import { recordInvalidOutcome } from "./outcomes.ts"

export const eventConsumer = (topic: EventTopic, options: IngestConsumerOptions) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const queue = yield* IngestQueue
      const recorded = yield* OutcomeStore
      const manager = yield* EventManager

      const recordFailure = (delivery: Delivery, code: string) =>
        recordInvalidOutcome(
          recorded,
          delivery.payload.event.project_id,
          categoryOfEventType(delivery.payload.event.event.type),
          code,
        )

      const execute = Effect.fn(`ingest.${topic}.processEvent`)(function* (delivery: Delivery) {
        const { event, receivedAt, configRevision, projectRoot } = delivery.payload
        return yield* runIngest(
          manager.save(event, {
            receivedAt,
            configRevision,
            projectRoot,
            complete: Option.some(queue.complete(topic, delivery)),
          }),
          {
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
        leaseSeconds: options.leaseSeconds,
        timeoutFailure: new TimeoutError({ reason: "事件处理超时" }),
        claim: (leaseSeconds, limit) => queue.claim(topic, leaseSeconds, limit),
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
