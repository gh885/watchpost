import { isAlertWebhookUrl, isEmail, type AlertAction } from "@watchpost/contract"

export const parseAlertEmails = (raw: string): readonly string[] => {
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

export const isValidOptionalWebhookUrl = (raw: string): boolean => {
  const trimmed = raw.trim()
  return trimmed.length === 0 || isAlertWebhookUrl(trimmed)
}

export const extractAlertActionFields = (
  actions: readonly AlertAction[] | undefined,
): { readonly webhook: string; readonly emails: string } => ({
  webhook: actions?.find((action) => action.type === "webhook")?.url ?? "",
  emails:
    actions
      ?.filter((action) => action.type === "email")
      .map((action) => action.to)
      .join(", ") ?? "",
})

export const buildAlertActions = (
  webhookRaw: string,
  emailsRaw: string,
  maxActions: number,
): AlertAction[] | undefined => {
  const actions: AlertAction[] = []
  const webhook = webhookRaw.trim()
  if (webhook.length > 0) {
    if (!isAlertWebhookUrl(webhook)) return undefined
    actions.push({ type: "webhook", url: webhook })
  }
  for (const email of parseAlertEmails(emailsRaw)) {
    if (!isEmail(email)) return undefined
    actions.push({ type: "email", to: email })
  }
  return actions.length > maxActions ? undefined : actions
}
