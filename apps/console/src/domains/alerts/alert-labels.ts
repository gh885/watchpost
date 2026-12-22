import type { CreateAlertRuleArgs } from "@watchpost/contract"
import type { TFunction } from "i18next"

import type { DeliveryState } from "./queries.ts"
import type { AlertRuleFieldErrorKey } from "./validation.ts"

export const ALERT_DELIVERY_STATE_VARIANT: Readonly<
  Record<DeliveryState, "default" | "destructive" | "outline">
> = {
  pending: "outline",
  processing: "outline",
  delivered: "default",
  failed: "destructive",
}

export function alertRuleErrorLabel(
  t: TFunction<"settings">,
  key: AlertRuleFieldErrorKey | undefined,
): string | undefined {
  switch (key) {
    case undefined:
      return undefined
    case "nameRequired":
      return t("alerts.dialog.nameRequired")
    case "nameTooLong":
      return t("alerts.dialog.nameTooLong")
    case "nonNegativeInteger":
      return t("alerts.dialog.nonNegativeInteger")
    case "positiveInteger":
      return t("alerts.dialog.positiveInteger")
    case "throttleRange":
      return t("alerts.dialog.throttleRange")
    case "webhookInvalid":
      return t("alerts.dialog.webhookInvalid")
    default:
      return key satisfies never
  }
}

export function alertConditionLabel(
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
