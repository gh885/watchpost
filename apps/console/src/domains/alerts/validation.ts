import {
  AlertThresholdSchema,
  AlertThrottleSecondsSchema,
  AlertWindowSecondsSchema,
  MAX_ALERT_ACTIONS,
  MAX_ALERT_RULE_NAME_LENGTH,
  MAX_ENVIRONMENT_LENGTH,
  isEnvironmentName,
  type CreateAlertRuleArgs,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

import {
  alertEmailsListSchema,
  alertWebhookSchema,
  buildAlertActions,
} from "#/shared/alert-actions.ts"
import { strictIntForSchema, trimmedFilteredStringSchema } from "#/shared/schema.ts"

export type AlertRuleFormValues = {
  readonly name: string
  readonly environment: string
  readonly type: CreateAlertRuleArgs["payload"]["condition"]["type"]
  readonly threshold: string
  readonly windowSeconds: string
  readonly throttleSeconds: string
  readonly webhook: string
  readonly emails: string
  readonly enabled: boolean
}

const ALERT_RULE_FIELD_ERROR_VALUES = [
  "nameRequired",
  "nameTooLong",
  "environmentTooLong",
  "environmentInvalid",
  "nonNegativeInteger",
  "positiveInteger",
  "throttleRange",
  "webhookInvalid",
  "emailInvalid",
  "tooManyActions",
] as const
const alertRuleFieldErrorSchema = Schema.Literals(ALERT_RULE_FIELD_ERROR_VALUES)
export type AlertRuleFieldErrorKey = typeof alertRuleFieldErrorSchema.Type
export const isAlertRuleFieldErrorKey = Schema.is(alertRuleFieldErrorSchema)

export const alertRuleNameSchema = trimmedFilteredStringSchema((value) =>
  value.length === 0
    ? "nameRequired"
    : value.length > MAX_ALERT_RULE_NAME_LENGTH
      ? "nameTooLong"
      : true,
)

export const alertEnvironmentSchema = trimmedFilteredStringSchema((value) =>
  value.length === 0
    ? true
    : value.length > MAX_ENVIRONMENT_LENGTH
      ? "environmentTooLong"
      : isEnvironmentName(value)
        ? true
        : "environmentInvalid",
)

export const alertThresholdSchema = strictIntForSchema(AlertThresholdSchema, "nonNegativeInteger")
export const alertWindowSchema = strictIntForSchema(AlertWindowSecondsSchema, "positiveInteger")
export const alertThrottleSchema = strictIntForSchema(AlertThrottleSecondsSchema, "throttleRange")

const alertRuleCommonFields = {
  name: alertRuleNameSchema,
  environment: alertEnvironmentSchema,
  throttleSeconds: alertThrottleSchema,
  webhook: alertWebhookSchema,
  emails: alertEmailsListSchema,
  enabled: Schema.Boolean,
}

const alertRuleFormSchema = Schema.Union([
  Schema.Struct({
    ...alertRuleCommonFields,
    type: Schema.Literal("new_issue"),
  }),
  Schema.Struct({
    ...alertRuleCommonFields,
    type: Schema.Literal("regression"),
  }),
  Schema.Struct({
    ...alertRuleCommonFields,
    type: Schema.Literal("event_frequency"),
    threshold: alertThresholdSchema,
    windowSeconds: alertWindowSchema,
  }),
])

export function buildAlertRulePayload(
  values: AlertRuleFormValues,
): CreateAlertRuleArgs["payload"] | undefined {
  const decoded = Schema.decodeOption(alertRuleFormSchema)(values)
  if (Option.isNone(decoded)) return undefined
  const parsed = decoded.value
  const condition: CreateAlertRuleArgs["payload"]["condition"] =
    parsed.type === "event_frequency"
      ? {
          type: "event_frequency",
          threshold: parsed.threshold,
          window_seconds: parsed.windowSeconds,
        }
      : { type: parsed.type }
  const actions = buildAlertActions(parsed.webhook, parsed.emails, MAX_ALERT_ACTIONS)
  if (actions === undefined) return undefined
  return {
    name: parsed.name,
    environment: parsed.environment === "" ? Option.none() : Option.some(parsed.environment),
    condition,
    throttleSeconds: parsed.throttleSeconds,
    enabled: parsed.enabled,
    actions,
  }
}
