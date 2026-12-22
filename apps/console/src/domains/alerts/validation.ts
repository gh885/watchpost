import {
  MAX_ALERT_RULE_NAME_LENGTH,
  MAX_ALERT_THROTTLE_SECONDS,
  isAlertWebhookUrl,
  type CreateAlertRuleArgs,
} from "@watchpost/contract"

export { MAX_ALERT_RULE_NAME_LENGTH, MAX_ALERT_THROTTLE_SECONDS }

function parseStrictInt(raw: string): number | undefined {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return undefined
  const parsed = Number.parseInt(trimmed, 10)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

export function isValidWebhookUrl(raw: string): boolean {
  const trimmed = raw.trim()
  return trimmed === "" || isAlertWebhookUrl(trimmed)
}

export type AlertRuleFormValues = {
  readonly name: string
  readonly type: CreateAlertRuleArgs["payload"]["condition"]["type"]
  readonly threshold: string
  readonly windowSeconds: string
  readonly throttleSeconds: string
  readonly webhook: string
  readonly enabled: boolean
}

export type AlertRuleFieldErrorKey =
  | "nameRequired"
  | "nameTooLong"
  | "nonNegativeInteger"
  | "positiveInteger"
  | "throttleRange"
  | "webhookInvalid"

export function validateAlertRuleName(raw: string): AlertRuleFieldErrorKey | undefined {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return "nameRequired"
  if (trimmed.length > MAX_ALERT_RULE_NAME_LENGTH) return "nameTooLong"
  return undefined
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

export function buildAlertRulePayload(
  values: AlertRuleFormValues,
): CreateAlertRuleArgs["payload"] | undefined {
  if (
    validateAlertRuleName(values.name) !== undefined ||
    validateAlertThrottle(values.throttleSeconds) !== undefined ||
    validateAlertWebhook(values.webhook) !== undefined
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
  const url = values.webhook.trim()
  return {
    name: values.name.trim(),
    condition,
    throttleSeconds,
    enabled: values.enabled,
    actions: url === "" ? [] : [{ type: "webhook", url }],
  }
}
