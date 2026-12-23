import { alertStoreLayer, notificationOutboxLayer } from "@watchpost/alerts/db"
import { ingestQueueLayer, outcomeStoreLayer } from "@watchpost/inbox/db"
import { EventManager, eventManagerStoresLayer } from "@watchpost/ingest"
import { actionLogLayer } from "@watchpost/issues/db"
import {
  cronMonitorStoreLayer,
  monitorNotificationOutboxLayer,
  uptimeMonitorStoreLayer,
} from "@watchpost/monitors/db"
import type { SmtpConfig } from "@watchpost/runtime"
import { webCryptoLayer } from "@watchpost/runtime/runtime"
import { Layer, Option } from "effect"

import { alertConsumer } from "./alerts/alert-consumer.ts"
import { deliveryConsumer, monitorDeliveryConsumer } from "./alerts/delivery-consumer.ts"
import { smtpEmailSenderLayer } from "./alerts/email-sender.ts"
import { consumer } from "./ingest/consumer.ts"
import { webhookHttpClientLayer } from "./webhook-http.ts"

export interface WorkerConsumersOptions {
  readonly concurrency: number
  readonly leaseSeconds: number
  readonly maxAttempts: number
  readonly pollMilliseconds: number
  readonly retryBackoffCapSeconds: number
  readonly deliveryMaxAttempts: number
  readonly allowPrivateWebhookTargets?: boolean
  readonly smtp?: Option.Option<SmtpConfig>
  readonly consoleUrl?: string
}

export const workerStoresLayer = (options: { readonly artifactsRetentionDays: number }) =>
  Layer.provideMerge(
    Layer.mergeAll(
      eventManagerStoresLayer(options),
      actionLogLayer,
      alertStoreLayer,
      notificationOutboxLayer,
      cronMonitorStoreLayer,
      uptimeMonitorStoreLayer,
      monitorNotificationOutboxLayer,
      ingestQueueLayer,
      outcomeStoreLayer,
    ),
    webCryptoLayer,
  )

export const workerConsumersLayer = (options: WorkerConsumersOptions) =>
  Layer.mergeAll(
    consumer(options),
    alertConsumer(options),
    deliveryConsumer({
      pollMilliseconds: options.pollMilliseconds,
      maxAttempts: options.deliveryMaxAttempts,
      leaseSeconds: options.leaseSeconds,
      retryBackoffCapSeconds: options.retryBackoffCapSeconds,
    }),
    monitorDeliveryConsumer({
      pollMilliseconds: options.pollMilliseconds,
      maxAttempts: options.deliveryMaxAttempts,
      leaseSeconds: options.leaseSeconds,
      retryBackoffCapSeconds: options.retryBackoffCapSeconds,
    }),
  ).pipe(
    Layer.provide([
      EventManager.layer,
      webhookHttpClientLayer({ allowPrivateTargets: options.allowPrivateWebhookTargets ?? false }),
      smtpEmailSenderLayer({
        smtp: options.smtp ?? Option.none(),
        consoleUrl: options.consoleUrl ?? "",
      }),
    ]),
  )
