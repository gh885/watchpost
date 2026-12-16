import { IssueIdSchema } from "@watchpost/issues"
import type { Db } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { Context, type Effect, type Option, Schema } from "effect"

import {
  AlertActionSchema,
  AlertRuleIdSchema,
  DeliveryStateSchema,
  type AlertAction,
  type DeliveryState,
} from "../rule/model.ts"
import type { AlertError, AlertStoreError, HitInput } from "../rule/service.ts"
import type { NotificationPayload } from "./model.ts"

export type EnqueueInput = HitInput

export const DeliveryRecordSchema = Schema.Struct({
  id: Schema.String,
  ruleId: AlertRuleIdSchema,
  ruleName: Schema.String,
  hitId: Schema.String,
  projectId: ProjectIdSchema,
  issueId: IssueIdSchema,
  target: AlertActionSchema,
  state: DeliveryStateSchema,
  attempts: Schema.Int,
  lastError: Schema.OptionFromNullOr(Schema.String),
  availableAt: Schema.Finite,
  createdAt: Schema.Finite,
  deliveredAt: Schema.OptionFromNullOr(Schema.Finite),
})

export type DeliveryRecord = typeof DeliveryRecordSchema.Type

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
    readonly exhaust: (delivery: Delivery) => Effect.Effect<boolean, AlertError>
  }
>()("watchpost/alerts/NotificationOutbox") {}
