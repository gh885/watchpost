import { NotificationPayloadSchema } from "@watchpost/alerts"
import { NotificationOutbox, type Delivery } from "@watchpost/alerts/service"
import { Cause, Duration, Effect, Layer, Metric, Option, Schedule, Schema } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"

const LEASE_SECONDS = 60

const TIMEOUT_SECONDS = 10

const BACKOFF_CAP_SECONDS = 300

const RETRYABLE_STATUS = (status: number) => status === 429 || status >= 500

const encodeBody = Schema.encodeEffect(Schema.fromJsonString(NotificationPayloadSchema))

const post = (delivery: Delivery) =>
  Effect.gen(function* () {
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

      const deliver = Effect.fn("notification.deliver")(function* (delivery: Delivery) {
        const failFrom = (reason: string, retryable: boolean) => {
          const exhausted = delivery.attempts >= options.maxAttempts
          return outbox.fail(delivery, {
            reason,
            retryAfter:
              retryable && !exhausted
                ? Option.some(Math.min(BACKOFF_CAP_SECONDS, 2 ** delivery.attempts))
                : Option.none(),
          })
        }
        const response = yield* post(delivery)
        if (response.status >= 200 && response.status < 300) {
          const settled = yield* outbox.complete(delivery)
          if (!settled) {
            yield* Effect.logDebug("租约已失效", { delivery: delivery.id })
            return
          }
          yield* Metric.update(outcomes, "delivered")
          yield* Effect.logDebug("通知已投递", { delivery: delivery.id, rule: delivery.target.url })
          return
        }
        const reason = `http_${response.status}`
        const retryable = RETRYABLE_STATUS(response.status)
        yield* Effect.logWarning("通知投递失败", { delivery: delivery.id, reason })
        const settled = yield* failFrom(reason, retryable)
        if (!settled) {
          yield* Effect.logDebug("租约已失效", { delivery: delivery.id })
          return
        }
        yield* Metric.update(outcomes, retryable ? "retry" : "failed")
      })

      const drain = Effect.fn("notification.drain")(function* () {
        const claimed = yield* outbox.claim(LEASE_SECONDS)
        if (Option.isNone(claimed)) {
          yield* Effect.sleep(Duration.millis(options.pollMilliseconds))
          return
        }
        yield* deliver(claimed.value).pipe(
          Effect.catchCause((cause: Cause.Cause<unknown>) =>
            Effect.logError("通知投递异常", cause).pipe(
              Effect.andThen(
                outbox.fail(claimed.value, {
                  reason: "transport_failure",
                  retryAfter:
                    claimed.value.attempts >= options.maxAttempts
                      ? Option.none()
                      : Option.some(Math.min(BACKOFF_CAP_SECONDS, 2 ** claimed.value.attempts)),
                }),
              ),
              Effect.andThen((settled) =>
                settled
                  ? Effect.void
                  : Effect.logDebug("租约已失效", { delivery: claimed.value.id }),
              ),
            ),
          ),
        )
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
