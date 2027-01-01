import {
  AlertActionSchema,
  EmailSchema,
  MAX_ALERT_ACTIONS,
  isAlertWebhookUrl,
  isEmail,
  type AlertAction,
} from "@watchpost/contract"
import { Option, Schema, SchemaGetter } from "effect"

import { trimmedFilteredStringSchema } from "#/shared/schema.ts"

const parseAlertEmails = (raw: string): readonly string[] => {
  const seen = new Set<string>()
  const result: string[] = []
  for (const part of raw.split(/[\s,;]+/u)) {
    const email = part.trim()
    if (email.length === 0) continue
    const key = email.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(email)
  }
  return result
}

export const alertWebhookSchema = trimmedFilteredStringSchema((value) =>
  value.length === 0 || isAlertWebhookUrl(value) ? true : "webhookInvalid",
)

export const alertEmailsListSchema = Schema.String.pipe(
  Schema.check(
    Schema.makeFilter((raw: string) =>
      parseAlertEmails(raw).every(isEmail) ? true : "emailInvalid",
    ),
  ),
  Schema.decodeTo(Schema.Array(EmailSchema), {
    decode: SchemaGetter.transform((raw: string) => parseAlertEmails(raw)),
    encode: SchemaGetter.transform((emails: readonly string[]) => emails.join(", ")),
  }),
)

export const alertEmailsFieldSchema = (hasWebhook: boolean) =>
  alertEmailsListSchema.pipe(
    Schema.check(
      Schema.makeFilter((emails: readonly string[]) =>
        emails.length + (hasWebhook ? 1 : 0) > MAX_ALERT_ACTIONS ? "tooManyActions" : true,
      ),
    ),
  )

export const isValidOptionalWebhookUrl = (raw: string): boolean =>
  Option.isSome(Schema.decodeOption(alertWebhookSchema)(raw))

export const extractAlertActionFields = (
  actions: readonly AlertAction[] | undefined,
): { readonly webhook: string; readonly emails: string } => ({
  webhook: actions?.find(AlertActionSchema.guards.webhook)?.url ?? "",
  emails:
    actions
      ?.filter(AlertActionSchema.guards.email)
      .map((action) => action.to)
      .join(", ") ?? "",
})

export const buildAlertActions = (
  webhook: string,
  emails: readonly string[],
  maxActions: number,
): AlertAction[] | undefined => {
  const actions: AlertAction[] = []
  if (webhook.length > 0) actions.push({ type: "webhook", url: webhook })
  for (const to of emails) actions.push({ type: "email", to })
  const actionsSchema = Schema.Array(AlertActionSchema).check(Schema.isMaxLength(maxActions))
  return Schema.is(actionsSchema)(actions) ? actions : undefined
}
