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

export type Delivery = {
  readonly id: string
  readonly token: string
  readonly attempts: number
  readonly target: AlertAction
  readonly payload: NotificationPayload
}

export type FailOptions = {
  readonly reason: string
  readonly retryAfter: Option.Option<number>
}

/** @effect-expect-leaking Db */
export class NotificationOutbox extends Context.Service<
  NotificationOutbox,
  {
    readonly claim: (leaseSeconds: number) => Effect.Effect<Option.Option<Delivery>, AlertError>
    readonly deliveries: (
      projectId: ProjectId,
      query: DeliveryQuery,
    ) => Effect.Effect<readonly DeliveryRecord[], AlertStoreError, Db>
    readonly retry: (
      projectId: ProjectId,
      deliveryId: string,
    ) => Effect.Effect<Option.Option<DeliveryRecord>, AlertStoreError, Db>
    readonly complete: (delivery: Delivery) => Effect.Effect<boolean, AlertError, Db>
    readonly fail: (
      delivery: Delivery,
      options: FailOptions,
    ) => Effect.Effect<boolean, AlertError, Db>
    readonly exhaust: (delivery: Delivery) => Effect.Effect<boolean, AlertError, Db>
    readonly prune: (before: Date, batchSize: number) => Effect.Effect<number, AlertError, Db>
  }
>()("watchpost/alerts/NotificationOutbox") {}
