import type { EventIdSchema } from "@watchpost/events/interfaces"
import type { IssueId } from "@watchpost/issues"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Context, type Effect, type Option } from "effect"

import type { AlertAction, AlertCondition, AlertRuleId, DeliveryState } from "../rule/model.ts"
import type { AlertError, AlertStoreError } from "../rule/service.ts"
import type { NotificationPayload } from "./model.ts"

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
    readonly exhaust: (delivery: Delivery) => Effect.Effect<boolean, AlertError>
  }
>()("watchpost/alerts/NotificationOutbox") {}
