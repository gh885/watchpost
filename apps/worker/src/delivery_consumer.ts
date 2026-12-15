import { NotificationPayloadSchema } from "@watchpost/alerts"
import { NotificationOutbox, type Delivery } from "@watchpost/alerts/service"
import { Cause, Duration, Effect, Layer, Metric, Option, Schedule, Schema } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"

import { runDeliveryLifecycle, type DeliveryExecution } from "./delivery_lifecycle.ts"

const LEASE_SECONDS = 60

const TIMEOUT_SECONDS = 10

const BACKOFF_CAP_SECONDS = 300

const RETRYABLE_STATUS = (status: number) => status === 429 || status >= 500

const encodeBody = Schema.encodeEffect(Schema.fromJsonString(NotificationPayloadSchema))

const post = Effect.fnUntraced(function* (delivery: Delivery) {
  const client = yield* HttpClient.HttpClient
  const body = yield* encodeBody(delivery.payload)
  const request = HttpClientRequest.post(delivery.target.url).pipe(
    HttpClientRequest.setHeader("content-type", "application/json"),
    HttpClientRequest.setHeader("x-watchpost-delivery", delivery.id),
    HttpClientRequest.bodyText(body),
  )
  return yield* client.execute(request).pipe(Effect.timeout(Duration.seconds(TIMEOUT_SECONDS)))
})

export const deliveryConsumer = (options: {
  readonly pollMilliseconds: number
  readonly maxAttempts: number
}) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const outbox = yield* NotificationOutbox
      const outcomes = Metric.frequency("notification.delivery.outcomes")

      const execute = Effect.fn("notification.deliver")(function* (
        delivery: Delivery,
      ): Effect.fn.Return<DeliveryExecution<void, string>, never, HttpClient.HttpClient> {
        return yield* post(delivery).pipe(
          Effect.flatMap((response) => {
            if (response.status >= 200 && response.status < 300) {
              return Effect.succeed<DeliveryExecution<void, string>>({
                kind: "succeeded",
                value: undefined,
              })
            }
            const reason = `http_${response.status}`
            return Effect.logWarning("通知投递失败", { delivery: delivery.id, reason }).pipe(
              Effect.as<DeliveryExecution<void, string>>({
                kind: "failed",
                failure: reason,
                retryable: RETRYABLE_STATUS(response.status),
              }),
            )
          }),
          Effect.catchCause((cause) => {
            if (Cause.hasInterrupts(cause)) return Effect.interrupt
            return Effect.logError("通知投递异常", cause).pipe(
              Effect.as<DeliveryExecution<void, string>>({
                kind: "failed",
                failure: "transport_failure",
                retryable: true,
              }),
            )
          }),
        )
      })

      const drain = Effect.fn("notification.drain")(function* () {
        const claimed = yield* outbox.claim(LEASE_SECONDS)
        if (Option.isNone(claimed)) {
          yield* Effect.sleep(Duration.millis(options.pollMilliseconds))
          return
        }
        const delivery = claimed.value
        const outcome = yield* runDeliveryLifecycle({
          policy: {
            attempts: delivery.attempts,
            maxAttempts: options.maxAttempts,
            backoffCapSeconds: BACKOFF_CAP_SECONDS,
          },
          execute: execute(delivery),
          exhaust: outbox.exhaust(delivery),
          complete: () => outbox.complete(delivery),
          fail: (reason, retryAfter) => outbox.fail(delivery, { reason, retryAfter }),
        })
        switch (outcome.kind) {
          case "completed":
            yield* Metric.update(outcomes, "delivered")
            yield* Effect.logDebug("通知已投递", {
              delivery: delivery.id,
              rule: delivery.target.url,
            })
            return
          case "exhausted":
            yield* Effect.logWarning("通知重试耗尽", {
              delivery: delivery.id,
              attempts: delivery.attempts,
            })
            yield* Metric.update(outcomes, "exhausted")
            return
          case "retried":
            yield* Metric.update(outcomes, "retry")
            return
          case "failed":
            yield* Metric.update(outcomes, "failed")
            return
          case "lease_lost":
            yield* Effect.logDebug("租约已失效", { delivery: delivery.id })
            return
        }
      })

      yield* drain().pipe(
        Effect.catchCauseIf(
          (cause) => !Cause.hasInterrupts(cause),
          (cause) =>
            Effect.logError("通知投递循环失败", cause).pipe(
              Effect.andThen(Effect.sleep("1 second")),
            ),
        ),
        Effect.repeat(Schedule.forever),
      )
    }),
  )
