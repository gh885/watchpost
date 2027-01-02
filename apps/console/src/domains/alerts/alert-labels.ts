import {
  AlertActionSchema,
  AlertConditionSchema,
  MAX_ALERT_ACTIONS,
  MAX_ALERT_RULE_NAME_LENGTH,
  MAX_ALERT_THROTTLE_SECONDS,
  MAX_ENVIRONMENT_LENGTH,
  type AlertAction,
  type AlertCondition,
  type DeliveryState,
} from "@watchpost/contract"
import type { TFunction } from "i18next"

import { isAlertRuleFieldErrorKey, type AlertRuleFieldErrorKey } from "./validation.ts"

type SettingsLabel = (t: TFunction<"settings">) => string

export const ALERT_DELIVERY_STATE_VARIANT: Readonly<
  Record<DeliveryState, "default" | "destructive" | "outline">
> = {
  pending: "outline",
  processing: "outline",
  delivered: "default",
  failed: "destructive",
}

const alertRuleErrorLabels: Readonly<Record<AlertRuleFieldErrorKey, SettingsLabel>> = {
  nameRequired: (t: TFunction<"settings">) => t("alerts.dialog.nameRequired"),
  nameTooLong: (t: TFunction<"settings">) =>
    t("alerts.dialog.nameTooLong", { max: MAX_ALERT_RULE_NAME_LENGTH }),
  environmentTooLong: (t: TFunction<"settings">) =>
    t("alerts.dialog.environmentTooLong", { max: MAX_ENVIRONMENT_LENGTH }),
  environmentInvalid: (t: TFunction<"settings">) => t("alerts.dialog.environmentInvalid"),
  nonNegativeInteger: (t: TFunction<"settings">) => t("alerts.dialog.nonNegativeInteger"),
  positiveInteger: (t: TFunction<"settings">) => t("alerts.dialog.positiveInteger"),
  throttleRange: (t: TFunction<"settings">) =>
    t("alerts.dialog.throttleRange", { max: MAX_ALERT_THROTTLE_SECONDS }),
  webhookInvalid: (t: TFunction<"settings">) => t("alerts.dialog.webhookInvalid"),
  emailInvalid: (t: TFunction<"settings">) => t("alerts.dialog.emailInvalid"),
  tooManyActions: (t: TFunction<"settings">) =>
    t("alerts.dialog.tooManyActions", { max: MAX_ALERT_ACTIONS }),
}

export const alertRuleError = (t: TFunction<"settings">) => (key: string) => {
  const error = isAlertRuleFieldErrorKey(key) ? key : undefined
  return error === undefined ? undefined : alertRuleErrorLabels[error](t)
}

const alertActionChannelLabels: Readonly<Record<AlertAction["type"], SettingsLabel>> = {
  webhook: (t: TFunction<"settings">) => t("alerts.delivery.channelWebhook"),
  email: (t: TFunction<"settings">) => t("alerts.delivery.channelEmail"),
}

export function alertActionChannelLabel(
  t: TFunction<"settings">,
  type: AlertAction["type"],
): string {
  return alertActionChannelLabels[type](t)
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

export const alertConditionSummary = (
  t: TFunction<"settings">,
  condition: AlertCondition,
): string =>
  AlertConditionSchema.match(condition, {
    new_issue: () => t("alerts.condition.newIssue"),
    regression: () => t("alerts.condition.regression"),
    event_frequency: ({ threshold, window_seconds }) =>
      t("alerts.condition.frequencySummary", {
        count: threshold,
        window: alertDurationLabel(t, "window", window_seconds),
      }),
  })

const throttleDurationLabels: Readonly<Partial<Record<number, SettingsLabel>>> = {
  0: (t: TFunction<"settings">) => t("alerts.throttle.none"),
  300: (t: TFunction<"settings">) => t("alerts.throttle.5m"),
  1800: (t: TFunction<"settings">) => t("alerts.throttle.30m"),
  3600: (t: TFunction<"settings">) => t("alerts.throttle.1h"),
  86400: (t: TFunction<"settings">) => t("alerts.throttle.1d"),
}

const windowDurationLabels: Readonly<Partial<Record<number, SettingsLabel>>> = {
  300: (t: TFunction<"settings">) => t("alerts.window.5m"),
  900: (t: TFunction<"settings">) => t("alerts.window.15m"),
  3600: (t: TFunction<"settings">) => t("alerts.window.1h"),
  21600: (t: TFunction<"settings">) => t("alerts.window.6h"),
  86400: (t: TFunction<"settings">) => t("alerts.window.1d"),
}

export function alertDurationLabel(
  t: TFunction<"settings">,
  kind: "throttle" | "window",
  seconds: number,
): string {
  const label = (kind === "throttle" ? throttleDurationLabels : windowDurationLabels)[seconds]
  if (label !== undefined) return label(t)
  return kind === "throttle"
    ? t("alerts.throttle.seconds", { count: seconds })
    : t("alerts.window.seconds", { count: seconds })
}

const deliveryStateLabels: Readonly<Record<DeliveryState, SettingsLabel>> = {
  pending: (t: TFunction<"settings">) => t("alerts.delivery.state.pending"),
  processing: (t: TFunction<"settings">) => t("alerts.delivery.state.processing"),
  delivered: (t: TFunction<"settings">) => t("alerts.delivery.state.delivered"),
  failed: (t: TFunction<"settings">) => t("alerts.delivery.state.failed"),
}

export function alertDeliveryStateLabel(t: TFunction<"settings">, state: DeliveryState): string {
  return deliveryStateLabels[state](t)
}
