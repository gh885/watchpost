import { NotificationPayloadSchema } from "@watchpost/alerts"
import { NotificationOutbox, type Delivery } from "@watchpost/alerts/service"
import { Cause, Duration, Effect, Layer, Schema } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"

import type { DeliveryExecution } from "./delivery_lifecycle.ts"
import { queueConsumer } from "./polling.ts"

const LEASE_SECONDS = 60
const TIMEOUT_SECONDS = 10
const BACKOFF_CAP_SECONDS = 300

const encodeBody = Schema.encodeEffect(Schema.fromJsonString(NotificationPayloadSchema))

export const deliveryConsumer = (options: {
  readonly pollMilliseconds: number
  readonly maxAttempts: number
}) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const outbox = yield* NotificationOutbox
      const client = yield* HttpClient.HttpClient

      const execute = Effect.fn("notification.deliver")(function* (
        delivery: Delivery,
      ): Effect.fn.Return<DeliveryExecution<void, string>> {
        return yield* Effect.gen(function* () {
          const request = HttpClientRequest.post(delivery.target.url).pipe(
            HttpClientRequest.setHeader("content-type", "application/json"),
            HttpClientRequest.setHeader("x-watchpost-delivery", delivery.id),
            HttpClientRequest.bodyText(yield* encodeBody(delivery.payload)),
          )
          const response = yield* client
            .execute(request)
            .pipe(Effect.timeout(Duration.seconds(TIMEOUT_SECONDS)))
          if (response.status >= 200 && response.status < 300)
            return { kind: "succeeded", value: undefined } as const
          const reason = `http_${response.status}`
          yield* Effect.logWarning("通知投递失败", { delivery: delivery.id, reason })
          return {
            kind: "failed",
            failure: reason,
            retryable: response.status === 429 || response.status >= 500,
          } as const
        }).pipe(
          Effect.catchCause((cause) =>
            Cause.hasInterrupts(cause)
              ? Effect.interrupt
              : Effect.logError("通知投递异常", cause).pipe(
                  Effect.as<DeliveryExecution<void, string>>({
                    kind: "failed",
                    failure: "transport_failure",
                    retryable: true,
                  }),
                ),
          ),
        )
      })

      yield* queueConsumer({
        span: "notification.drain",
        metric: "notification.delivery.outcomes",
        errorMessage: "通知投递循环失败",
        exhaustedMessage: "通知重试耗尽",
        deliveryLogKey: "delivery",
        pollMilliseconds: options.pollMilliseconds,
        maxAttempts: options.maxAttempts,
        backoffCapSeconds: BACKOFF_CAP_SECONDS,
        claim: outbox.claim(LEASE_SECONDS),
        execute,
        exhaust: outbox.exhaust,
        complete: outbox.complete,
        fail: (delivery, reason, retryAfter) => outbox.fail(delivery, { reason, retryAfter }),
        completedMetric: () => "delivered",
        onCompleted: (delivery) =>
          Effect.logDebug("通知已投递", { delivery: delivery.id, rule: delivery.target.url }),
      })
    }),
  )
