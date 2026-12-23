import { formatAlertEmail, NotificationPayloadSchema, type AlertAction } from "@watchpost/alerts"
import { NotificationOutbox } from "@watchpost/alerts/service"
import { formatMonitorEmail, MonitorNotificationPayloadSchema } from "@watchpost/monitors"
import { MonitorNotificationOutbox } from "@watchpost/monitors/service"
import type { Db } from "@watchpost/postgres"
import { Cause, Duration, Effect, Layer, type Option, type Schema } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"

import type { DeliveryExecution } from "../delivery-lifecycle.ts"
import { queueConsumer } from "../polling.ts"
import { EmailSender } from "./email-sender.ts"

const DEFAULT_LEASE_SECONDS = 60
const TIMEOUT_SECONDS = 10
const DEFAULT_BACKOFF_CAP_SECONDS = 300

type DeliveryItem<P> = {
  readonly id: string
  readonly token: string
  readonly attempts: number
  readonly target: AlertAction
  readonly payload: P
}

type OutboxLike<D, E> = {
  readonly claim: (leaseSeconds: number) => Effect.Effect<Option.Option<D>, E>
  readonly complete: (delivery: D) => Effect.Effect<boolean, E, Db>
  readonly fail: (
    delivery: D,
    options: { readonly reason: string; readonly retryAfter: Option.Option<number> },
  ) => Effect.Effect<boolean, E, Db>
  readonly exhaust: (delivery: D) => Effect.Effect<boolean, E, Db>
}

const targetLabel = (target: AlertAction): string =>
  target.type === "webhook" ? target.url : target.to

const runOutboxConsumer = <P, E>(config: {
  readonly span: string
  readonly metric: string
  readonly payloadSchema: Schema.Top & {
    readonly Type: P
    readonly Encoded: unknown
    readonly EncodingServices: never
  }
  readonly formatEmail: (
    payload: P,
    options: { readonly consoleUrl: string },
  ) => { readonly subject: string; readonly text: string }
  readonly outbox: OutboxLike<DeliveryItem<P>, E>
  readonly pollMilliseconds: number
  readonly maxAttempts: number
  readonly leaseSeconds: number
  readonly retryBackoffCapSeconds: number
}) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    const emailSender = yield* EmailSender
    const setBody = HttpClientRequest.schemaBodyJson(config.payloadSchema)

    const executeWebhook = Effect.fn("notification.webhook")(function* (
      delivery: DeliveryItem<P>,
      url: string,
    ) {
      return yield* Effect.gen(function* () {
        const request = yield* HttpClientRequest.post(url).pipe(
          HttpClientRequest.setHeader("x-watchpost-delivery", delivery.id),
          setBody(delivery.payload),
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

    const execute = Effect.fn("notification.deliver")(function* (delivery: DeliveryItem<P>) {
      if (delivery.target.type === "email") {
        const formatted = config.formatEmail(delivery.payload, {
          consoleUrl: emailSender.consoleUrl,
        })
        return yield* emailSender.send({
          deliveryId: delivery.id,
          to: delivery.target.to,
          subject: formatted.subject,
          text: formatted.text,
        })
      }
      return yield* executeWebhook(delivery, delivery.target.url)
    })

    yield* queueConsumer({
      span: config.span,
      metric: config.metric,
      errorMessage: "通知投递循环失败",
      exhaustedMessage: "通知重试耗尽",
      deliveryLogKey: "delivery",
      pollMilliseconds: config.pollMilliseconds,
      maxAttempts: config.maxAttempts,
      backoffCapSeconds: config.retryBackoffCapSeconds,
      claim: config.outbox.claim(config.leaseSeconds),
      execute,
      exhaust: config.outbox.exhaust,
      complete: config.outbox.complete,
      fail: (delivery, reason, retryAfter) => config.outbox.fail(delivery, { reason, retryAfter }),
      completedMetric: () => "delivered",
      onCompleted: (delivery) =>
        Effect.logDebug("通知已投递", {
          delivery: delivery.id,
          target: targetLabel(delivery.target),
        }),
    })
  })

export const deliveryConsumer = (options: {
  readonly pollMilliseconds: number
  readonly maxAttempts: number
  readonly leaseSeconds?: number
  readonly retryBackoffCapSeconds?: number
}) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const outbox = yield* NotificationOutbox
      yield* runOutboxConsumer({
        span: "notification.drain",
        metric: "notification.delivery.outcomes",
        payloadSchema: NotificationPayloadSchema,
        formatEmail: formatAlertEmail,
        outbox,
        pollMilliseconds: options.pollMilliseconds,
        maxAttempts: options.maxAttempts,
        leaseSeconds: options.leaseSeconds ?? DEFAULT_LEASE_SECONDS,
        retryBackoffCapSeconds: options.retryBackoffCapSeconds ?? DEFAULT_BACKOFF_CAP_SECONDS,
      })
    }),
  )

export const monitorDeliveryConsumer = (options: {
  readonly pollMilliseconds: number
  readonly maxAttempts: number
  readonly leaseSeconds?: number
  readonly retryBackoffCapSeconds?: number
}) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const outbox = yield* MonitorNotificationOutbox
      yield* runOutboxConsumer({
        span: "monitor.notification.drain",
        metric: "monitor.notification.delivery.outcomes",
        payloadSchema: MonitorNotificationPayloadSchema,
        formatEmail: formatMonitorEmail,
        outbox,
        pollMilliseconds: options.pollMilliseconds,
        maxAttempts: options.maxAttempts,
        leaseSeconds: options.leaseSeconds ?? DEFAULT_LEASE_SECONDS,
        retryBackoffCapSeconds: options.retryBackoffCapSeconds ?? DEFAULT_BACKOFF_CAP_SECONDS,
      })
    }),
  )
