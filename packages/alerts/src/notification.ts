import { EventIdSchema } from "@watchpost/events/interfaces"
import type { Db } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects/model"
import type { IssueId } from "@watchpost/issues/model"
import { Context, Schema, type Effect, type Option } from "effect"
import type { AlertError } from "./alert-store.ts"
import {
  AlertConditionSchema,
  AlertRuleIdSchema,
  type AlertAction,
  type AlertCondition,
  type AlertRuleId,
} from "./model.ts"

export const DELIVERY_STATE_VALUES = ["pending", "processing", "delivered", "failed"] as const

export const DeliveryStateSchema = Schema.Literals(DELIVERY_STATE_VALUES)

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
    readonly complete: (delivery: Delivery) => Effect.Effect<void, AlertError, Db>
    readonly fail: (delivery: Delivery, options: FailOptions) => Effect.Effect<void, AlertError>
  }
>()("watchpost/alerts/NotificationOutbox") {}
