import {
  AlertActionSchema,
  AlertConditionSchema,
  AlertRuleIdSchema,
  DELIVERY_STATE_VALUES,
  DeliveryStateSchema,
  type AlertRuleId,
} from "@watchpost/alerts/model"
import { EventIdSchema } from "@watchpost/events/interfaces"
import { CorruptError, NotFoundError, UnavailableError } from "@watchpost/failure"
import { IssueIdSchema } from "@watchpost/issues/model"
import { ProjectIdSchema } from "@watchpost/projects/model"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { AlertRuleParamsSchema, ProjectParamsSchema } from "../schema/params.ts"
import { TimestampSchema } from "../schema/vocabulary.ts"

const errors = [CorruptError, NotFoundError, UnavailableError]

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

const AlertHitViewSchema = Schema.Struct({
  id: Schema.String,
  ruleId: AlertRuleIdSchema,
  ruleName: Schema.String,
  projectId: ProjectIdSchema,
  issueId: IssueIdSchema,
  eventId: EventIdSchema,
  observed: Schema.Int,
  firedAt: TimestampSchema,
})

export type AlertHitView = typeof AlertHitViewSchema.Type

const DeliveryViewSchema = Schema.Struct({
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
  availableAt: TimestampSchema,
  createdAt: TimestampSchema,
  deliveredAt: Schema.OptionFromNullOr(TimestampSchema),
})

export type DeliveryView = typeof DeliveryViewSchema.Type

const deliveryParams = Schema.Struct({
  projectId: ProjectIdSchema,
  deliveryId: Schema.String.check(Schema.isUUID()),
})

const deliveriesQuery = Schema.Struct({
  state: Schema.optionalKey(Schema.Literals(DELIVERY_STATE_VALUES)),
  limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
})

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

const hitsQuery = Schema.Struct({
  limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
})

const listAlertRulesEndpoint = HttpApiEndpoint.get(
  "listAlertRules",
  "/api/:projectId/alert-rules",
  {
    params: ProjectParamsSchema,
    success: Schema.Struct({ rules: Schema.Array(AlertRuleViewSchema) }),
    error: errors,
  },
)

const createAlertRuleEndpoint = HttpApiEndpoint.post(
  "createAlertRule",
  "/api/:projectId/alert-rules",
  {
    params: ProjectParamsSchema,
    payload: rulePayload,
    success: AlertRuleViewSchema,
    error: errors,
  },
)

const updateAlertRuleEndpoint = HttpApiEndpoint.put(
  "updateAlertRule",
  "/api/:projectId/alert-rules/:ruleId",
  {
    params: AlertRuleParamsSchema,
    payload: rulePayload,
    success: AlertRuleViewSchema,
    error: errors,
  },
)

const deleteAlertRuleEndpoint = HttpApiEndpoint.delete(
  "deleteAlertRule",
  "/api/:projectId/alert-rules/:ruleId",
  {
    params: AlertRuleParamsSchema,
    success: Schema.Struct({ deleted: Schema.Boolean }),
    error: errors,
  },
)

const listAlertHitsEndpoint = HttpApiEndpoint.get("listAlertHits", "/api/:projectId/alert-hits", {
  params: ProjectParamsSchema,
  query: hitsQuery,
  success: Schema.Struct({ hits: Schema.Array(AlertHitViewSchema) }),
  error: errors,
})

const listAlertDeliveriesEndpoint = HttpApiEndpoint.get(
  "listAlertDeliveries",
  "/api/:projectId/alert-deliveries",
  {
    params: ProjectParamsSchema,
    query: deliveriesQuery,
    success: Schema.Struct({ deliveries: Schema.Array(DeliveryViewSchema) }),
    error: errors,
  },
)

const retryAlertDeliveryEndpoint = HttpApiEndpoint.post(
  "retryAlertDelivery",
  "/api/:projectId/alert-deliveries/:deliveryId/retry",
  {
    params: deliveryParams,
    success: DeliveryViewSchema,
    error: errors,
  },
)

export const alertsGroup = HttpApiGroup.make("alerts")
  .add(
    listAlertRulesEndpoint,
    createAlertRuleEndpoint,
    updateAlertRuleEndpoint,
    deleteAlertRuleEndpoint,
    listAlertHitsEndpoint,
    listAlertDeliveriesEndpoint,
    retryAlertDeliveryEndpoint,
  )
  .middleware(Authorization)

type ParamsOf<Endpoint> = HttpApiEndpoint.Params<Endpoint>["Type"]
type QueryOf<Endpoint> = HttpApiEndpoint.Query<Endpoint>["Type"]
type PayloadOf<Endpoint> = HttpApiEndpoint.Payload<Endpoint>["Type"]

export type ListAlertRulesArgs = {
  readonly params: ParamsOf<typeof listAlertRulesEndpoint>
}
export type CreateAlertRuleArgs = {
  readonly params: ParamsOf<typeof createAlertRuleEndpoint>
  readonly payload: PayloadOf<typeof createAlertRuleEndpoint>
}
export type UpdateAlertRuleArgs = {
  readonly params: ParamsOf<typeof updateAlertRuleEndpoint>
  readonly payload: PayloadOf<typeof updateAlertRuleEndpoint>
}
export type DeleteAlertRuleArgs = {
  readonly params: ParamsOf<typeof deleteAlertRuleEndpoint>
}
export type ListAlertHitsArgs = {
  readonly params: ParamsOf<typeof listAlertHitsEndpoint>
  readonly query: QueryOf<typeof listAlertHitsEndpoint>
}
export type ListAlertDeliveriesArgs = {
  readonly params: ParamsOf<typeof listAlertDeliveriesEndpoint>
  readonly query: QueryOf<typeof listAlertDeliveriesEndpoint>
}
export type RetryAlertDeliveryArgs = {
  readonly params: ParamsOf<typeof retryAlertDeliveryEndpoint>
}

export type { AlertRuleId }
