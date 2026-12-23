export { EnvironmentNameSchema } from "@watchpost/events/interfaces"
export {
  ALERT_CONDITION_VALUES,
  AlertActionSchema,
  AlertConditionSchema,
  AlertHitSchema,
  AlertRuleIdSchema,
  AlertRuleNameSchema,
  AlertRuleSchema,
  AlertThrottleSecondsSchema,
  AlertThresholdSchema,
  AlertWebhookUrlSchema,
  AlertWindowSecondsSchema,
  DEFAULT_ALERT_WINDOW_SECONDS,
  DELIVERY_STATE_VALUES,
  DeliveryStateSchema,
  MAX_ALERT_ACTIONS,
  MAX_ALERT_RULE_NAME_LENGTH,
  MAX_ALERT_THROTTLE_SECONDS,
  isAlertWebhookUrl,
} from "./rule/model.ts"
export type {
  AlertAction,
  AlertCondition,
  AlertHit,
  AlertRule,
  AlertRuleId,
  DeliveryState,
  Occurrence,
} from "./rule/model.ts"
export type { Evaluation } from "./rule/engine.ts"
export { evaluate, matchesEnvironment } from "./rule/engine.ts"
export {
  DeliveryRecordSchema,
  NOTIFICATION_PAYLOAD_VERSION,
  NotificationPayloadSchema,
} from "./outbox/model.ts"
export type { DeliveryRecord, NotificationPayload } from "./outbox/model.ts"
export {
  buildConsoleUrl,
  formatAlertEmail,
  sanitizeEmailSubject,
  type FormattedAlertEmail,
} from "./outbox/email.ts"
