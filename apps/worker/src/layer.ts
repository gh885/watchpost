import { alertStoreLayer, notificationOutboxLayer } from "@watchpost/alerts/db"
import { artifactStoreLayer } from "@watchpost/artifacts/db"
import { eventStoreLayer } from "@watchpost/eventstore/db"
import { events } from "@watchpost/eventstore/db/schema"
import { ingestQueueLayer, outcomeStoreLayer } from "@watchpost/inbox/db"
import { actionLogLayer, issueStoreLayer } from "@watchpost/issues/db"
import { releaseStoreLayer } from "@watchpost/releases/db"
import { webCryptoLayer } from "@watchpost/runtime/runtime"
import { traceStoreLayer } from "@watchpost/traces/db"
import { Layer } from "effect"

import { alertConsumer } from "./alert_consumer.ts"
import { consumer } from "./consumer.ts"
import { deliveryConsumer } from "./delivery_consumer.ts"
import { EventManager } from "./event_manager.ts"
import { webhookHttpClientLayer } from "./webhook_http.ts"

export interface WorkerConsumersOptions {
  readonly concurrency: number
  readonly leaseSeconds: number
  readonly maxAttempts: number
  readonly pollMilliseconds: number
  readonly retryBackoffCapSeconds: number
  readonly deliveryMaxAttempts: number
  readonly allowPrivateWebhookTargets?: boolean
}

export const eventManagerStoresLayer = (options: { readonly artifactsRetentionDays: number }) =>
  Layer.provideMerge(
    Layer.mergeAll(
      eventStoreLayer,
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
    }),
  ).pipe(
    Layer.provide([
      EventManager.layer,
      webhookHttpClientLayer({ allowPrivateTargets: options.allowPrivateWebhookTargets ?? false }),
    ]),
  )
