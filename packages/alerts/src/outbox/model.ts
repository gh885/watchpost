import { EventIdSchema } from "@watchpost/events/interfaces"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

import { AlertConditionSchema, AlertRuleIdSchema } from "../rule/model.ts"

export const NOTIFICATION_PAYLOAD_VERSION = 1

export const NotificationPayloadSchema = Schema.Struct({
  version: Schema.Literal(NOTIFICATION_PAYLOAD_VERSION),
  rule: Schema.Struct({ id: AlertRuleIdSchema, name: Schema.String }),
  project_id: ProjectIdSchema,
  issue_id: Schema.String.check(Schema.isUUID()),
  event_id: EventIdSchema,
  condition: AlertConditionSchema,
  observed: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  fired_at: Schema.Finite,
})

export type NotificationPayload = typeof NotificationPayloadSchema.Type
