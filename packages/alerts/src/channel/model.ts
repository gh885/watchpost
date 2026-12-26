import { EmailSchema } from "@watchpost/events/interfaces"
import { Schema } from "effect"

export const DELIVERY_STATE_VALUES = ["pending", "processing", "delivered", "failed"] as const
export const DeliveryStateSchema = Schema.Literals(DELIVERY_STATE_VALUES)
export type DeliveryState = typeof DeliveryStateSchema.Type

export const isAlertWebhookUrl = (value: string): boolean => {
  if (/\s/u.test(value)) return false
  const parsed = URL.parse(value)
  return (
    parsed !== null &&
    (parsed.protocol === "http:" || parsed.protocol === "https:") &&
    parsed.hostname !== "" &&
    parsed.username === "" &&
    parsed.password === ""
  )
}

export const AlertWebhookUrlSchema = Schema.String.check(Schema.makeFilter(isAlertWebhookUrl))

export const AlertActionSchema = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("webhook"),
    url: AlertWebhookUrlSchema,
  }),
  Schema.Struct({
    type: Schema.Literal("email"),
    to: EmailSchema,
  }),
])
  .annotate({ identifier: "AlertAction", title: "告警动作", description: "告警触发后的通知动作" })
  .pipe(Schema.toTaggedUnion("type"))
export type AlertAction = typeof AlertActionSchema.Type
