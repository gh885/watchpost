import { NotificationPayloadSchema } from "@watchpost/alerts"
import { NotificationOutbox, type Delivery } from "@watchpost/alerts/service"
import { Cause, Duration, Effect, Layer } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"

import type { DeliveryExecution } from "./delivery-lifecycle.ts"
import { EmailSender } from "./email-sender.ts"
import { queueConsumer } from "./polling.ts"

const LEASE_SECONDS = 60
const TIMEOUT_SECONDS = 10
const BACKOFF_CAP_SECONDS = 300

const setNotificationBody = HttpClientRequest.schemaBodyJson(NotificationPayloadSchema)

const targetLabel = (target: Delivery["target"]): string =>
  target.type === "webhook" ? target.url : target.to

export const deliveryConsumer = (options: {
  readonly pollMilliseconds: number
  readonly maxAttempts: number
}) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const outbox = yield* NotificationOutbox
      const client = yield* HttpClient.HttpClient
      const emailSender = yield* EmailSender

      const executeWebhook = Effect.fn("notification.webhook")(function* (
        delivery: Delivery,
        url: string,
      ) {
        return yield* Effect.gen(function* () {
          const request = yield* HttpClientRequest.post(url).pipe(
            HttpClientRequest.setHeader("x-watchpost-delivery", delivery.id),
            setNotificationBody(delivery.payload),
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
          Effect.catchCauseIf(
            (cause) => !Cause.hasInterrupts(cause),
            (cause) =>
              Effect.logError("通知投递异常", cause).pipe(
                Effect.as<DeliveryExecution<void, string>>({
                  kind: "failed",
                  failure: "transport_failure",
                  retryable: true,
                }),
              ),
          ),
        )
      })

      const execute = Effect.fn("notification.deliver")(function* (delivery: Delivery) {
        if (delivery.target.type === "email") {
          return yield* emailSender.send({
            deliveryId: delivery.id,
            to: delivery.target.to,
            payload: delivery.payload,
          })
        }
        return yield* executeWebhook(delivery, delivery.target.url)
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
          Effect.logDebug("通知已投递", {
            delivery: delivery.id,
            target: targetLabel(delivery.target),
          }),
      })
    }),
  )
