import {
  AlertActionSchema,
  AlertConditionSchema,
  AlertEnvironmentSchema,
  AlertHitSchema,
  AlertRuleIdSchema,
  AlertRuleNameSchema,
  AlertThrottleSecondsSchema,
  DeliveryRecordSchema,
  DeliveryStateSchema,
  MAX_ALERT_ACTIONS,
  type AlertHit,
  type AlertRuleId,
  type DeliveryRecord,
} from "@watchpost/alerts"
import { TimestampSchema } from "@watchpost/events/interfaces"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { DeletedSchema, RecentLimitSchema } from "../schema/pagination.ts"
import {
  AlertRuleParamsSchema,
  ProjectParamsSchema,
  UuidSchema,
  projectParams,
} from "../schema/params.ts"

export const AlertRuleViewSchema = Schema.Struct({
  id: AlertRuleIdSchema,
  projectId: ProjectIdSchema,
  name: Schema.String,
  environment: Schema.OptionFromNullOr(AlertEnvironmentSchema),
  condition: AlertConditionSchema,
  throttleSeconds: Schema.Int,
  enabled: Schema.Boolean,
  actions: Schema.Array(AlertActionSchema),
  createdAt: TimestampSchema,
  hits: Schema.Int,
  lastFiredAt: Schema.OptionFromNullOr(TimestampSchema),
})

export type AlertRuleView = typeof AlertRuleViewSchema.Type
export type AlertHitView = AlertHit
export type DeliveryView = DeliveryRecord

const recentLimit = Schema.optionalKey(RecentLimitSchema)

const rulePayload = Schema.Struct({
  name: AlertRuleNameSchema,
  environment: Schema.optionalKey(Schema.OptionFromNullOr(AlertEnvironmentSchema)),
  condition: AlertConditionSchema,
  throttleSeconds: AlertThrottleSecondsSchema,
  enabled: Schema.Boolean,
  actions: Schema.Array(AlertActionSchema).check(Schema.isMaxLength(MAX_ALERT_ACTIONS)),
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
      success: Schema.Struct({ hits: Schema.Array(AlertHitSchema) }),
    }),
    HttpApiEndpoint.get("listAlertDeliveries", "/alert-deliveries", {
      params: ProjectParamsSchema,
      query: Schema.Struct({ state: Schema.optionalKey(DeliveryStateSchema), limit: recentLimit }),
      success: Schema.Struct({ deliveries: Schema.Array(DeliveryRecordSchema) }),
    }),
    HttpApiEndpoint.post("retryAlertDelivery", "/alert-deliveries/:deliveryId/retry", {
      params: projectParams({ deliveryId: UuidSchema }),
      success: DeliveryRecordSchema,
    }),
  )
  .prefix("/api/:projectId")
  .middleware(Authorization)

export type { AlertRuleId }
