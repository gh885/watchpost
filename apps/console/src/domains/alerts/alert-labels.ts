import {
  AlertActionSchema,
  AlertConditionSchema,
  MAX_ALERT_ACTIONS,
  MAX_ALERT_RULE_NAME_LENGTH,
  MAX_ALERT_THROTTLE_SECONDS,
  MAX_ENVIRONMENT_LENGTH,
  type AlertAction,
  type AlertCondition,
  type CreateAlertRuleArgs,
  type DeliveryState,
} from "@watchpost/contract"
import type { TFunction } from "i18next"

import { localizedStandardSchema, type StringFieldSchema } from "#/shared/schema.ts"

import { isAlertRuleFieldErrorKey, type AlertRuleFieldErrorKey } from "./validation.ts"

export const ALERT_DELIVERY_STATE_VARIANT: Readonly<
  Record<DeliveryState, "default" | "destructive" | "outline">
> = {
  pending: "outline",
  processing: "outline",
  delivered: "default",
  failed: "destructive",
}

function alertRuleErrorLabel(
  t: TFunction<"settings">,
  key: AlertRuleFieldErrorKey | undefined,
): string | undefined {
  switch (key) {
    case undefined:
      return undefined
    case "nameRequired":
      return t("alerts.dialog.nameRequired")
    case "nameTooLong":
      return t("alerts.dialog.nameTooLong", { max: MAX_ALERT_RULE_NAME_LENGTH })
    case "environmentTooLong":
      return t("alerts.dialog.environmentTooLong", { max: MAX_ENVIRONMENT_LENGTH })
    case "environmentInvalid":
      return t("alerts.dialog.environmentInvalid")
    case "nonNegativeInteger":
      return t("alerts.dialog.nonNegativeInteger")
    case "positiveInteger":
      return t("alerts.dialog.positiveInteger")
    case "throttleRange":
      return t("alerts.dialog.throttleRange", { max: MAX_ALERT_THROTTLE_SECONDS })
    case "webhookInvalid":
      return t("alerts.dialog.webhookInvalid")
    case "emailInvalid":
      return t("alerts.dialog.emailInvalid")
    case "tooManyActions":
      return t("alerts.dialog.tooManyActions", { max: MAX_ALERT_ACTIONS })
    default:
      return key satisfies never
  }
}

export const alertRuleFieldValidator = <S extends StringFieldSchema>(
  t: TFunction<"settings">,
  schema: S,
) =>
  localizedStandardSchema(schema, (key) =>
    alertRuleErrorLabel(t, isAlertRuleFieldErrorKey(key) ? key : undefined),
  )

export function alertActionChannelLabel(
  t: TFunction<"settings">,
  type: AlertAction["type"],
): string {
  switch (type) {
    case "webhook":
      return t("alerts.delivery.channelWebhook")
    case "email":
      return t("alerts.delivery.channelEmail")
    default:
      return type satisfies never
  }
}

export function alertActionTargetText(target: AlertAction): string {
  return AlertActionSchema.match(target, {
    webhook: ({ url }) => url,
    email: ({ to }) => to,
  })
}

export function alertActionsSummary(
  t: TFunction<"settings">,
  actions: readonly AlertAction[],
): string {
  if (actions.length === 0) return t("alerts.rules.actionsNone")
  let webhooks = 0
  let emails = 0
  for (const action of actions) {
    if (AlertActionSchema.guards.webhook(action)) webhooks += 1
    else emails += 1
  }
  const parts: string[] = []
  if (webhooks > 0) parts.push(t("alerts.rules.actionsWebhook", { count: webhooks }))
  if (emails > 0) parts.push(t("alerts.rules.actionsEmail", { count: emails }))
  return parts.join(" · ")
}

function alertConditionLabel(
  t: TFunction<"settings">,
  type: CreateAlertRuleArgs["payload"]["condition"]["type"],
): string {
  switch (type) {
    case "new_issue":
      return t("alerts.condition.newIssue")
    case "regression":
      return t("alerts.condition.regression")
    case "event_frequency":
      return t("alerts.condition.frequency")
    default:
      return type satisfies never
  }
}

export const alertConditionSummary = (
  t: TFunction<"settings">,
  condition: AlertCondition,
): string =>
  AlertConditionSchema.match(condition, {
    new_issue: () => alertConditionLabel(t, "new_issue"),
    regression: () => alertConditionLabel(t, "regression"),
    event_frequency: ({ threshold, window_seconds }) =>
      t("alerts.condition.frequencySummary", {
        count: threshold,
        window: alertDurationLabel(t, "window", window_seconds),
      }),
  })

export function alertDurationLabel(
  t: TFunction<"settings">,
  kind: "throttle" | "window",
  seconds: number,
): string {
  if (kind === "throttle") {
    switch (seconds) {
      case 0:
        return t("alerts.throttle.none")
      case 300:
        return t("alerts.throttle.5m")
      case 1800:
        return t("alerts.throttle.30m")
      case 3600:
        return t("alerts.throttle.1h")
      case 86400:
        return t("alerts.throttle.1d")
      default:
        return t("alerts.throttle.seconds", { count: seconds })
    }
  }
  switch (seconds) {
    case 300:
      return t("alerts.window.5m")
    case 900:
      return t("alerts.window.15m")
    case 3600:
      return t("alerts.window.1h")
    case 21600:
      return t("alerts.window.6h")
    case 86400:
      return t("alerts.window.1d")
    default:
      return t("alerts.window.seconds", { count: seconds })
  }
}

export function alertDeliveryStateLabel(t: TFunction<"settings">, state: DeliveryState): string {
  switch (state) {
    case "pending":
      return t("alerts.delivery.state.pending")
    case "processing":
      return t("alerts.delivery.state.processing")
    case "delivered":
      return t("alerts.delivery.state.delivered")
    case "failed":
      return t("alerts.delivery.state.failed")
    default:
      return state satisfies never
  }
}
