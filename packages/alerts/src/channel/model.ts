import { EmailSchema } from "@watchpost/events/interfaces"
import { Result, Schema } from "effect"

import { stripIpv6Brackets } from "./ip-address.ts"

export const DELIVERY_STATE_VALUES = ["pending", "processing", "delivered", "failed"] as const
export const DeliveryStateSchema = Schema.Literals(DELIVERY_STATE_VALUES)
export type DeliveryState = typeof DeliveryStateSchema.Type

export type AlertWebhookUrlProblem =
  | "Whitespace"
  | "InvalidFormat"
  | "UnsupportedProtocol"
  | "Credentials"
  | "MissingHostname"

export const parseAlertWebhookUrl = (value: string): Result.Result<URL, AlertWebhookUrlProblem> => {
  if (/\s/u.test(value)) return Result.fail("Whitespace")
  const parsed = URL.parse(value)
  if (parsed === null) return Result.fail("InvalidFormat")
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return Result.fail("UnsupportedProtocol")
  }
  if (parsed.username !== "" || parsed.password !== "") return Result.fail("Credentials")
  if (stripIpv6Brackets(parsed.hostname) === "") return Result.fail("MissingHostname")
  return Result.succeed(parsed)
}

export const isAlertWebhookUrl = (value: string): boolean =>
  Result.isSuccess(parseAlertWebhookUrl(value))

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

export const encodeAlertActions = Schema.encodeEffect(Schema.Array(AlertActionSchema))
export const decodeAlertActions = Schema.decodeUnknownEffect(Schema.Array(AlertActionSchema))
