import {
  AlertThresholdSchema,
  AlertThrottleSecondsSchema,
  AlertWindowSecondsSchema,
  MAX_ALERT_ACTIONS,
  MAX_ALERT_RULE_NAME_LENGTH,
  MAX_ENVIRONMENT_LENGTH,
  isEnvironmentName,
  type AlertAction,
  type CreateAlertRuleArgs,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

import { formDecoder, strictIntForSchema, trimmedFilteredStringSchema } from "#/shared/schema.ts"

import {
  actionCountLimit,
  alertEmailsFieldSchema,
  alertWebhookSchema,
  buildAlertActions,
} from "./alert-actions.ts"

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

export const alertRuleNameSchema = trimmedFilteredStringSchema((value) => {
  if (value.length === 0) return "nameRequired"
  return value.length > MAX_ALERT_RULE_NAME_LENGTH ? "nameTooLong" : true
})

export const alertEnvironmentSchema = trimmedFilteredStringSchema((value) => {
  if (value.length === 0) return true
  if (value.length > MAX_ENVIRONMENT_LENGTH) return "environmentTooLong"
  return isEnvironmentName(value) ? true : "environmentInvalid"
})

export const alertThresholdSchema = strictIntForSchema(AlertThresholdSchema, "nonNegativeInteger")
export const alertWindowSchema = strictIntForSchema(AlertWindowSecondsSchema, "positiveInteger")
export const alertThrottleSchema = strictIntForSchema(AlertThrottleSecondsSchema, "throttleRange")

const alertRuleCommonFields = {
  name: alertRuleNameSchema,
  environment: alertEnvironmentSchema,
  throttleSeconds: alertThrottleSchema,
  webhook: alertWebhookSchema,
  emails: alertEmailsFieldSchema,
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
]).check(actionCountLimit(MAX_ALERT_ACTIONS))

export type AlertRuleFormValues = typeof alertRuleFormSchema.Encoded & {
  readonly threshold: string
  readonly windowSeconds: string
}

export const alertRuleForm = formDecoder(alertRuleFormSchema)

export function buildAlertRulePayload(
  values: AlertRuleFormValues,
  existing?: readonly AlertAction[],
): CreateAlertRuleArgs["payload"] {
  const parsed = alertRuleForm.parse(values)
  const condition: CreateAlertRuleArgs["payload"]["condition"] =
    parsed.type === "event_frequency"
      ? {
          type: "event_frequency",
          threshold: parsed.threshold,
          window_seconds: parsed.windowSeconds,
        }
      : { type: parsed.type }
  const actions = buildAlertActions(parsed, values, existing)
  return {
    name: parsed.name,
    environment: parsed.environment === "" ? Option.none() : Option.some(parsed.environment),
    condition,
    throttleSeconds: parsed.throttleSeconds,
    enabled: parsed.enabled,
    actions,
  }
}
