import { EventIdSchema } from "@watchpost/events/interfaces"
import type { IssueId } from "@watchpost/issues/model"
import type { Db } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects/model"
import { Context, Schema, type Effect, type Option } from "effect"

import type { AlertError, AlertStoreError } from "./alert-store.ts"
import {
  AlertConditionSchema,
  AlertRuleIdSchema,
  type AlertAction,
  type AlertCondition,
  type AlertRuleId,
  type DeliveryState,
} from "./model.ts"

export { DeliveryStateSchema } from "./model.ts"

export const NOTIFICATION_PAYLOAD_VERSION = 1

export const NotificationPayloadSchema = Schema.Struct({
  version: Schema.Literal(NOTIFICATION_PAYLOAD_VERSION),
  rule: Schema.Struct({ id: AlertRuleIdSchema, name: Schema.String }),
  project_id: ProjectIdSchema,
  issue_id: Schema.String.check(Schema.isUUID()),
  event_id: EventIdSchema,
  condition: AlertConditionSchema,
  observed: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  fired_at: Schema.Finite,
})

export type NotificationPayload = typeof NotificationPayloadSchema.Type

export type EnqueueInput = {
  readonly ruleId: AlertRuleId
  readonly ruleName: string
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly eventId: typeof EventIdSchema.Type
  readonly condition: AlertCondition
  readonly observed: number
  readonly firedAt: number
  readonly actions: readonly AlertAction[]
}

export type DeliveryRecord = {
  readonly id: string
  readonly ruleId: AlertRuleId
  readonly ruleName: string
  readonly hitId: string
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly target: AlertAction
  readonly state: DeliveryState
  readonly attempts: number
  readonly lastError: Option.Option<string>
  readonly availableAt: number
  readonly createdAt: number
  readonly deliveredAt: Option.Option<number>
}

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
    readonly fail: (delivery: Delivery, options: FailOptions) => Effect.Effect<boolean, AlertError>
  }
>()("watchpost/alerts/NotificationOutbox") {}
