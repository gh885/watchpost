import { alertStoreLayer, notificationOutboxLayer } from "@watchpost/alerts/db"
import { artifactStoreLayer } from "@watchpost/artifacts/db"
import {
  attachmentStoreLayer,
  eventStoreLayer,
  userFeedbackStoreLayer,
} from "@watchpost/eventstore/db"
import { events } from "@watchpost/eventstore/db/schema"
import { ingestQueueLayer, outcomeStoreLayer } from "@watchpost/inbox/db"
import { actionLogLayer, issueStoreLayer } from "@watchpost/issues/db"
import {
  cronMonitorStoreLayer,
  monitorNotificationOutboxLayer,
  uptimeMonitorStoreLayer,
} from "@watchpost/monitors/db"
import { releaseStoreLayer } from "@watchpost/releases/db"
import type { SmtpConfig } from "@watchpost/runtime"
import { webCryptoLayer } from "@watchpost/runtime/runtime"
import { traceStoreLayer } from "@watchpost/traces/db"
import { Layer, Option } from "effect"

import { alertConsumer } from "./alert-consumer.ts"
import { consumer } from "./consumer.ts"
import { deliveryConsumer, monitorDeliveryConsumer } from "./delivery-consumer.ts"
import { smtpEmailSenderLayer } from "./email-sender.ts"
import { EventManager } from "./event-manager.ts"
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

export const eventManagerStoresLayer = (options: { readonly artifactsRetentionDays: number }) =>
  Layer.provideMerge(
    Layer.mergeAll(
      eventStoreLayer,
      attachmentStoreLayer,
      userFeedbackStoreLayer,
      issueStoreLayer(events),
      releaseStoreLayer,
      artifactStoreLayer({ retentionDays: options.artifactsRetentionDays }),
      traceStoreLayer,
    ),
    webCryptoLayer,
  )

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
