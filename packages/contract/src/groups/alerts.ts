import {
  AlertHitSchema,
  AlertRuleSchema,
  DeliveryRecordSchema,
  DeliveryStateSchema,
  MAX_ALERT_ACTIONS,
  type AlertHit,
  type AlertRuleId,
  type DeliveryRecord,
} from "@watchpost/alerts"
import { TimestampSchema } from "@watchpost/events/interfaces"
import { Schema, Struct } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

import { Authorization, endpointAnnotations } from "../authorization.ts"
import { DeletedSchema, RecentLimitSchema } from "../schema/pagination.ts"
import {
  AlertRuleParamsSchema,
  ProjectParamsSchema,
  UuidSchema,
  projectParams,
} from "../schema/params.ts"

export const AlertRuleViewSchema = Schema.Struct({
  ...AlertRuleSchema.fields,
  hits: Schema.Int,
  lastFiredAt: Schema.OptionFromNullOr(TimestampSchema),
}).annotate({
  identifier: "AlertRuleView",
  title: "告警规则视图",
  description: "告警规则及其近期触发统计",
})

export type AlertRuleView = typeof AlertRuleViewSchema.Type
export type AlertHitView = AlertHit
export type DeliveryView = DeliveryRecord

const recentLimit = Schema.optionalKey(RecentLimitSchema)

const rulePayload = Schema.Struct({
  ...Struct.pick(AlertRuleSchema.fields, ["name", "condition", "enabled", "throttleSeconds"]),
  environment: Schema.optionalKey(AlertRuleSchema.fields.environment),
  actions: AlertRuleSchema.fields.actions.check(Schema.isMaxLength(MAX_ALERT_ACTIONS)),
}).annotate({
  identifier: "AlertRulePayload",
  title: "告警规则载荷",
  description: "创建或更新告警规则的载荷",
})

export const alertsGroup = HttpApiGroup.make("alerts")
  .add(
    HttpApiEndpoint.get("listAlertRules", "/alert-rules", {
      params: ProjectParamsSchema,
      success: Schema.Struct({ rules: Schema.Array(AlertRuleViewSchema) }),
    }).annotateMerge(endpointAnnotations("alert:read", "列出告警规则")),
    HttpApiEndpoint.post("createAlertRule", "/alert-rules", {
      params: ProjectParamsSchema,
      payload: rulePayload,
      success: AlertRuleViewSchema,
    }).annotateMerge(endpointAnnotations("alert:write", "创建告警规则")),
    HttpApiEndpoint.put("updateAlertRule", "/alert-rules/:ruleId", {
      params: AlertRuleParamsSchema,
      payload: rulePayload,
      success: AlertRuleViewSchema,
    }).annotateMerge(endpointAnnotations("alert:write", "更新告警规则")),
    HttpApiEndpoint.delete("deleteAlertRule", "/alert-rules/:ruleId", {
      params: AlertRuleParamsSchema,
      success: DeletedSchema,
    }).annotateMerge(endpointAnnotations("alert:write", "删除告警规则")),
    HttpApiEndpoint.get("listAlertHits", "/alert-hits", {
      params: ProjectParamsSchema,
      query: Schema.Struct({ limit: recentLimit }),
      success: Schema.Struct({ hits: Schema.Array(AlertHitSchema) }),
    }).annotateMerge(endpointAnnotations("alert:read", "列出告警触发记录")),
    HttpApiEndpoint.get("listAlertDeliveries", "/alert-deliveries", {
      params: ProjectParamsSchema,
      query: Schema.Struct({ state: Schema.optionalKey(DeliveryStateSchema), limit: recentLimit }),
      success: Schema.Struct({ deliveries: Schema.Array(DeliveryRecordSchema) }),
    }).annotateMerge(endpointAnnotations("alert:read", "列出告警投递记录")),
    HttpApiEndpoint.post("retryAlertDelivery", "/alert-deliveries/:deliveryId/retry", {
      params: projectParams({ deliveryId: UuidSchema }),
      success: DeliveryRecordSchema,
    }).annotateMerge(endpointAnnotations("alert:write", "重试告警投递")),
  )
  .prefix("/api/:projectId")
  .middleware(Authorization)
  .annotate(OpenApi.Title, "告警")
  .annotate(OpenApi.Description, "项目的告警规则、触发记录与通知投递")

export type { AlertRuleId }
