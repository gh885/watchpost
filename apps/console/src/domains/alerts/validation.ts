import {
  MAX_ALERT_ACTIONS,
  MAX_ALERT_RULE_NAME_LENGTH,
  MAX_ALERT_THROTTLE_SECONDS,
  MAX_ENVIRONMENT_LENGTH,
  isEmail,
  isEnvironmentName,
  type CreateAlertRuleArgs,
} from "@watchpost/contract"
import { Option } from "effect"

import {
  buildAlertActions,
  isValidOptionalWebhookUrl,
  parseAlertEmails,
} from "#/shared/alert-actions.ts"
import { parseStrictInt } from "#/shared/format.ts"

export { MAX_ALERT_RULE_NAME_LENGTH, MAX_ALERT_THROTTLE_SECONDS, MAX_ENVIRONMENT_LENGTH }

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

export type AlertRuleFieldErrorKey =
  | "nameRequired"
  | "nameTooLong"
  | "environmentTooLong"
  | "environmentInvalid"
  | "nonNegativeInteger"
  | "positiveInteger"
  | "throttleRange"
  | "webhookInvalid"
  | "emailInvalid"
  | "tooManyActions"

export function validateAlertRuleName(raw: string): AlertRuleFieldErrorKey | undefined {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return "nameRequired"
  if (trimmed.length > MAX_ALERT_RULE_NAME_LENGTH) return "nameTooLong"
  return undefined
}

export function validateAlertEnvironment(raw: string): AlertRuleFieldErrorKey | undefined {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return undefined
  if (trimmed.length > MAX_ENVIRONMENT_LENGTH) return "environmentTooLong"
  return isEnvironmentName(trimmed) ? undefined : "environmentInvalid"
}

export function validateAlertThreshold(raw: string): AlertRuleFieldErrorKey | undefined {
  const parsed = parseStrictInt(raw)
  return parsed !== undefined && parsed >= 0 ? undefined : "nonNegativeInteger"
}

export function validateAlertWindow(raw: string): AlertRuleFieldErrorKey | undefined {
  const parsed = parseStrictInt(raw)
  return parsed !== undefined && parsed > 0 ? undefined : "positiveInteger"
}

export function validateAlertThrottle(raw: string): AlertRuleFieldErrorKey | undefined {
  const parsed = parseStrictInt(raw)
  return parsed !== undefined && parsed >= 0 && parsed <= MAX_ALERT_THROTTLE_SECONDS
    ? undefined
    : "throttleRange"
}

export function validateAlertWebhook(raw: string): AlertRuleFieldErrorKey | undefined {
  return isValidOptionalWebhookUrl(raw) ? undefined : "webhookInvalid"
}

export function validateAlertEmails(
  raw: string,
  hasWebhook = false,
): AlertRuleFieldErrorKey | undefined {
  const emails = parseAlertEmails(raw)
  if (!emails.every(isEmail)) return "emailInvalid"
  return emails.length + (hasWebhook ? 1 : 0) > MAX_ALERT_ACTIONS ? "tooManyActions" : undefined
}

export function buildAlertRulePayload(
  values: AlertRuleFormValues,
): CreateAlertRuleArgs["payload"] | undefined {
  if (
    validateAlertRuleName(values.name) !== undefined ||
    validateAlertEnvironment(values.environment) !== undefined ||
    validateAlertThrottle(values.throttleSeconds) !== undefined
  ) {
    return undefined
  }
  const throttleSeconds = parseStrictInt(values.throttleSeconds)
  if (throttleSeconds === undefined) return undefined
  let condition: CreateAlertRuleArgs["payload"]["condition"]
  if (values.type === "event_frequency") {
    const threshold = parseStrictInt(values.threshold)
    const windowSeconds = parseStrictInt(values.windowSeconds)
    if (threshold === undefined || windowSeconds === undefined || windowSeconds <= 0) {
      return undefined
    }
    condition = {
      type: "event_frequency",
      threshold,
      window_seconds: windowSeconds,
    }
  } else {
    condition = { type: values.type }
  }
  const actions = buildAlertActions(values.webhook, values.emails, MAX_ALERT_ACTIONS)
  if (actions === undefined) return undefined
  const environment = values.environment.trim()
  return {
    name: values.name.trim(),
    environment: environment === "" ? Option.none() : Option.some(environment),
    condition,
    throttleSeconds,
    enabled: values.enabled,
    actions,
  }
}
