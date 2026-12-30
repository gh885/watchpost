import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Context, type Effect, type Option } from "effect"

import type { AlertAction, DeliveryState } from "../channel/model.ts"
import type { AlertError, AlertStoreError, HitInput } from "../rule/service.ts"
import { DeliveryRecordSchema, type DeliveryRecord, type NotificationPayload } from "./model.ts"

export { DeliveryRecordSchema, type DeliveryRecord }

export type EnqueueInput = HitInput

export type DeliveryQuery = {
  readonly state: Option.Option<DeliveryState>
  readonly limit: number
}

export type OutboxDelivery<Payload> = {
  readonly id: string
  readonly token: string
  readonly attempts: number
  readonly target: AlertAction
  readonly payload: Payload
}

export type OutboxFailOptions = {
  readonly reason: string
  readonly retryAfter: Option.Option<number>
}

export type OutboxConsumerService<Payload, E> = {
  readonly claim: (
    leaseSeconds: number,
    limit?: number,
  ) => Effect.Effect<readonly OutboxDelivery<Payload>[], E, Db>
  readonly complete: (delivery: OutboxDelivery<Payload>) => Effect.Effect<boolean, E, Db>
  readonly fail: (
    delivery: OutboxDelivery<Payload>,
    options: OutboxFailOptions,
  ) => Effect.Effect<boolean, E, Db>
  readonly exhaust: (delivery: OutboxDelivery<Payload>) => Effect.Effect<boolean, E, Db>
  readonly prune: (before: Date, batchSize: number) => Effect.Effect<number, E, Db>
}

export type Delivery = OutboxDelivery<NotificationPayload>
export type FailOptions = OutboxFailOptions

/** @effect-expect-leaking Db */
export class NotificationOutbox extends Context.Service<
  NotificationOutbox,
  OutboxConsumerService<NotificationPayload, AlertError> & {
    readonly deliveries: (
      projectId: ProjectId,
      query: DeliveryQuery,
    ) => Effect.Effect<readonly DeliveryRecord[], AlertStoreError, Db>
    readonly retry: (
      projectId: ProjectId,
      deliveryId: string,
    ) => Effect.Effect<Option.Option<DeliveryRecord>, AlertStoreError, Db>
  }
>()("watchpost/alerts/NotificationOutbox") {}
