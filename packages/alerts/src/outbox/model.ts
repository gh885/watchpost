import { EventIdSchema, TimestampSchema } from "@watchpost/events/interfaces"
import { IssueIdSchema } from "@watchpost/issues"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

import { AlertActionSchema, DeliveryStateSchema } from "../channel/model.ts"
import { AlertConditionSchema, AlertRuleIdSchema } from "../rule/model.ts"

export const NOTIFICATION_PAYLOAD_VERSION = 1

export const NotificationPayloadSchema = Schema.Struct({
  version: Schema.Literal(NOTIFICATION_PAYLOAD_VERSION),
  rule: Schema.Struct({ id: AlertRuleIdSchema, name: Schema.String }),
  project_id: ProjectIdSchema,
  issue_id: Schema.String.check(Schema.isUUID()),
  event_id: EventIdSchema,
  environment: Schema.optionalKey(Schema.String),
  condition: AlertConditionSchema,
  observed: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  fired_at: Schema.Finite,
}).annotate({
  identifier: "NotificationPayload",
  title: "通知载荷",
  description: "入队等待投递的告警通知",
})

export type NotificationPayload = typeof NotificationPayloadSchema.Type

export const deliveryRecordBaseFields = {
  target: AlertActionSchema,
  state: DeliveryStateSchema,
  attempts: Schema.Int,
  lastError: Schema.OptionFromNullOr(Schema.String),
  availableAt: TimestampSchema,
  createdAt: TimestampSchema,
  deliveredAt: Schema.OptionFromNullOr(TimestampSchema),
}

export const DeliveryRecordSchema = Schema.Struct({
  id: Schema.String,
  ruleId: AlertRuleIdSchema,
  ruleName: Schema.String,
  hitId: Schema.String,
  projectId: ProjectIdSchema,
  issueId: IssueIdSchema,
  ...deliveryRecordBaseFields,
}).annotate({
  identifier: "DeliveryRecord",
  title: "告警投递记录",
  description: "告警通知的投递状态与重试信息",
})
export type DeliveryRecord = typeof DeliveryRecordSchema.Type
