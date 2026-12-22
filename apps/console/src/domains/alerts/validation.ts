import {
  MAX_ALERT_ENVIRONMENT_LENGTH,
  MAX_ALERT_RULE_NAME_LENGTH,
  MAX_ALERT_THROTTLE_SECONDS,
  isAlertEmail,
  isAlertEnvironment,
  isAlertWebhookUrl,
  type AlertAction,
  type CreateAlertRuleArgs,
} from "@watchpost/contract"
import { Option } from "effect"

export { MAX_ALERT_ENVIRONMENT_LENGTH, MAX_ALERT_RULE_NAME_LENGTH, MAX_ALERT_THROTTLE_SECONDS }

const MAX_ALERT_ACTIONS = 10

function parseStrictInt(raw: string): number | undefined {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return undefined
  const parsed = Number.parseInt(trimmed, 10)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

function parseAlertEmails(raw: string): readonly string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const part of raw.split(",")) {
    const email = part.trim()
    if (email === "") continue
    const key = email.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(email)
  }
  return result
}

export function isValidWebhookUrl(raw: string): boolean {
  const trimmed = raw.trim()
  return trimmed === "" || isAlertWebhookUrl(trimmed)
}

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
  if (trimmed.length > MAX_ALERT_ENVIRONMENT_LENGTH) return "environmentTooLong"
  return isAlertEnvironment(trimmed) ? undefined : "environmentInvalid"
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
  return isValidWebhookUrl(raw) ? undefined : "webhookInvalid"
}

export function validateAlertEmails(
  raw: string,
  hasWebhook = false,
): AlertRuleFieldErrorKey | undefined {
  const emails = parseAlertEmails(raw)
  for (const email of emails) {
    if (!isAlertEmail(email)) return "emailInvalid"
  }
  const totalActions = emails.length + (hasWebhook ? 1 : 0)
  return totalActions > MAX_ALERT_ACTIONS ? "tooManyActions" : undefined
}

export function buildAlertRulePayload(
  values: AlertRuleFormValues,
): CreateAlertRuleArgs["payload"] | undefined {
  const url = values.webhook.trim()
  if (
    validateAlertRuleName(values.name) !== undefined ||
    validateAlertEnvironment(values.environment) !== undefined ||
    validateAlertThrottle(values.throttleSeconds) !== undefined ||
    validateAlertWebhook(values.webhook) !== undefined ||
    validateAlertEmails(values.emails, url !== "") !== undefined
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
  const environment = values.environment.trim()
  const actions: AlertAction[] = []
  if (url !== "") actions.push({ type: "webhook", url })
  for (const email of parseAlertEmails(values.emails)) {
    actions.push({ type: "email", to: email })
  }
  return {
    name: values.name.trim(),
    environment: environment === "" ? Option.none() : Option.some(environment),
    condition,
    throttleSeconds,
    enabled: values.enabled,
    actions,
  }
}
