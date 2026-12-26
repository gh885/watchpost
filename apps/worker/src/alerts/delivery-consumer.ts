import {
  AlertActionSchema,
  formatAlertEmail,
  NotificationPayloadSchema,
  type AlertAction,
} from "@watchpost/alerts"
import {
  NotificationOutbox,
  type OutboxConsumerService,
  type OutboxDelivery,
} from "@watchpost/alerts/service"
import { formatMonitorEmail, MonitorNotificationPayloadSchema } from "@watchpost/monitors"
import { MonitorNotificationOutbox } from "@watchpost/monitors/service"
import { Cause, Duration, Effect, Layer, Option, type Schema } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"

import type { DeliveryExecution } from "../delivery-lifecycle.ts"
import { queueConsumer } from "../polling.ts"
import { targetHostErrorOf } from "../webhook-http.ts"
import { EmailSender } from "./email-sender.ts"

const DEFAULT_LEASE_SECONDS = 60
const TIMEOUT_SECONDS = 10
const DEFAULT_BACKOFF_CAP_SECONDS = 300

const targetLabel = (target: AlertAction): string =>
  AlertActionSchema.match(target, {
    webhook: ({ url }) => url,
    email: ({ to }) => to,
  })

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
  readonly outbox: OutboxConsumerService<P, E>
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
      delivery: OutboxDelivery<P>,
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
          (cause) => {
            const error = Cause.findErrorOption(cause)
            const targetError = Option.isSome(error) ? targetHostErrorOf(error.value) : undefined
            if (targetError !== undefined) {
              return Effect.logWarning("通知投递失败", {
                delivery: delivery.id,
                reason: targetError.reason,
              }).pipe(
                Effect.as<DeliveryExecution<void, string>>({
                  kind: "failed",
                  failure: targetError.reason,
                  retryable: targetError.reason === "dns_error",
                }),
              )
            }
            return Effect.logError("通知投递异常", cause).pipe(
              Effect.as<DeliveryExecution<void, string>>({
                kind: "failed",
                failure: "transport_failure",
                retryable: true,
              }),
            )
          },
        ),
      )
    })

    const execute = Effect.fn("notification.deliver")(function* (delivery: OutboxDelivery<P>) {
      return yield* AlertActionSchema.match(delivery.target, {
        email: (target) => {
          const formatted = config.formatEmail(delivery.payload, {
            consoleUrl: emailSender.consoleUrl,
          })
          return emailSender.send({
            deliveryId: delivery.id,
            to: target.to,
            subject: formatted.subject,
            text: formatted.text,
          })
        },
        webhook: (target) => executeWebhook(delivery, target.url),
      })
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
      claim: (limit) => config.outbox.claim(config.leaseSeconds, limit),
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
