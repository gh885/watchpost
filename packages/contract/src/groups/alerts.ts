import {
  AlertActionSchema,
  AlertConditionSchema,
  AlertRuleIdSchema,
  DeliveryStateSchema,
  type AlertRuleId,
} from "@watchpost/alerts"
import { EventIdSchema, TimestampSchema } from "@watchpost/events/interfaces"
import { IssueIdSchema } from "@watchpost/issues"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { DeletedSchema } from "../schema/pagination.ts"
import {
  AlertRuleParamsSchema,
  ProjectParamsSchema,
  UuidSchema,
  projectParams,
} from "../schema/params.ts"

const AlertRuleViewSchema = Schema.Struct({
  id: AlertRuleIdSchema,
  projectId: ProjectIdSchema,
  name: Schema.String,
  condition: AlertConditionSchema,
  throttleSeconds: Schema.Int,
  enabled: Schema.Boolean,
  actions: Schema.Array(AlertActionSchema),
  createdAt: TimestampSchema,
  hits: Schema.Int,
  lastFiredAt: Schema.OptionFromNullOr(TimestampSchema),
})

export type AlertRuleView = typeof AlertRuleViewSchema.Type

const alertRefFields = {
  ruleId: AlertRuleIdSchema,
  ruleName: Schema.String,
  projectId: ProjectIdSchema,
  issueId: IssueIdSchema,
}

const AlertHitViewSchema = Schema.Struct({
  id: Schema.String,
  ...alertRefFields,
  eventId: EventIdSchema,
  observed: Schema.Int,
  firedAt: TimestampSchema,
})

export type AlertHitView = typeof AlertHitViewSchema.Type

const DeliveryViewSchema = Schema.Struct({
  id: Schema.String,
  ...alertRefFields,
  hitId: Schema.String,
  target: AlertActionSchema,
  state: DeliveryStateSchema,
  attempts: Schema.Int,
  lastError: Schema.OptionFromNullOr(Schema.String),
  availableAt: TimestampSchema,
  createdAt: TimestampSchema,
  deliveredAt: Schema.OptionFromNullOr(TimestampSchema),
})

export type DeliveryView = typeof DeliveryViewSchema.Type

const recentLimit = Schema.optionalKey(
  Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
)

const rulePayload = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
  condition: AlertConditionSchema,
  throttleSeconds: Schema.Int.check(
    Schema.isGreaterThanOrEqualTo(0),
    Schema.isLessThanOrEqualTo(604_800),
  ),
  enabled: Schema.Boolean,
  actions: Schema.Array(AlertActionSchema).check(Schema.isMaxLength(10)),
})

export const alertsGroup = HttpApiGroup.make("alerts")
  .add(
    HttpApiEndpoint.get("listAlertRules", "/alert-rules", {
      params: ProjectParamsSchema,
      success: Schema.Struct({ rules: Schema.Array(AlertRuleViewSchema) }),
    }),
    HttpApiEndpoint.post("createAlertRule", "/alert-rules", {
      params: ProjectParamsSchema,
      payload: rulePayload,
      success: AlertRuleViewSchema,
    }),
    HttpApiEndpoint.put("updateAlertRule", "/alert-rules/:ruleId", {
      params: AlertRuleParamsSchema,
      payload: rulePayload,
      success: AlertRuleViewSchema,
    }),
    HttpApiEndpoint.delete("deleteAlertRule", "/alert-rules/:ruleId", {
      params: AlertRuleParamsSchema,
      success: DeletedSchema,
    }),
    HttpApiEndpoint.get("listAlertHits", "/alert-hits", {
      params: ProjectParamsSchema,
      query: Schema.Struct({ limit: recentLimit }),
      success: Schema.Struct({ hits: Schema.Array(AlertHitViewSchema) }),
    }),
    HttpApiEndpoint.get("listAlertDeliveries", "/alert-deliveries", {
      params: ProjectParamsSchema,
      query: Schema.Struct({ state: Schema.optionalKey(DeliveryStateSchema), limit: recentLimit }),
      success: Schema.Struct({ deliveries: Schema.Array(DeliveryViewSchema) }),
    }),
    HttpApiEndpoint.post("retryAlertDelivery", "/alert-deliveries/:deliveryId/retry", {
      params: projectParams({ deliveryId: UuidSchema }),
      success: DeliveryViewSchema,
    }),
  )
  .prefix("/api/:projectId")
  .middleware(Authorization)

export type { AlertRuleId }
