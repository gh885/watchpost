import {
  AlertActionSchema,
  isAlertWebhookUrl,
  isEmail,
  type AlertAction,
} from "@watchpost/contract"
import { Schema, SchemaGetter } from "effect"

const webhookLines = (raw: string) =>
  raw
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean)

export const alertWebhookSchema = Schema.String.pipe(
  Schema.decodeTo(Schema.Array(Schema.String), {
    decode: SchemaGetter.transform(webhookLines),
    encode: SchemaGetter.transform((urls) => urls.join("\n")),
  }),
  Schema.check(Schema.makeFilter((urls) => urls.every(isAlertWebhookUrl) || "webhookInvalid")),
)

export const alertEmailsFieldSchema = Schema.String.pipe(
  Schema.decodeTo(Schema.Array(Schema.String), {
    decode: SchemaGetter.transform((raw: string) => {
      const emails = raw.split(/[\s,;]+/u).filter(Boolean)
      const seen = new Set<string>()
      return emails.filter((email) => {
        const key = email.toLowerCase()
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    }),
    encode: SchemaGetter.transform((emails) => emails.join(", ")),
  }),
  Schema.check(Schema.makeFilter((emails) => emails.every(isEmail) || "emailInvalid")),
)

export const extractAlertActionFields = (actions: readonly AlertAction[] = []) => ({
  webhook: actions
    .filter(AlertActionSchema.guards.webhook)
    .map((action) => action.url)
    .join("\n"),
  emails: actions
    .filter(AlertActionSchema.guards.email)
    .map((action) => action.to)
    .join(", "),
})

export const buildAlertActions = (
  fields: { readonly webhook: readonly string[]; readonly emails: readonly string[] },
  input: { readonly webhook: string; readonly emails: string },
  existing: readonly AlertAction[] = [],
): readonly AlertAction[] => {
  const original = extractAlertActionFields(existing)
  if (input.webhook === original.webhook && input.emails === original.emails) return existing
  const actions: AlertAction[] = []
  for (const url of fields.webhook) actions.push({ type: "webhook", url })
  for (const to of fields.emails) actions.push({ type: "email", to })
  return actions
}

export const actionCountLimit = (maximum: number) =>
  Schema.makeFilter(
    (fields: { readonly webhook: readonly string[]; readonly emails: readonly string[] }) =>
      fields.webhook.length + fields.emails.length <= maximum || {
        path: ["emails"],
        issue: "tooManyActions",
      },
  )
