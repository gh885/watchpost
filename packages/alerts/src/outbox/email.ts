import type { AlertCondition } from "../rule/model.ts"
import type { NotificationPayload } from "./model.ts"

export const sanitizeEmailSubject = (value: string): string =>
  value.replace(/[\r\n]+/gu, " ").trim()

export const stripTrailingSlashes = (value: string): string => {
  let end = value.length
  while (end > 0 && value.charCodeAt(end - 1) === 47) end -= 1
  return end === value.length ? value : value.slice(0, end)
}

const describeCondition = (condition: AlertCondition): string => {
  switch (condition.type) {
    case "new_issue":
      return "新 Issue 首次出现"
    case "regression":
      return "已解决 Issue 回归"
    case "event_frequency":
      return `${condition.window_seconds} 秒内事件数超过 ${condition.threshold}`
    default:
      return condition satisfies never
  }
}

export type FormattedAlertEmail = {
  readonly subject: string
  readonly text: string
}

export const formatAlertEmail = (
  payload: NotificationPayload,
  options?: { readonly consoleUrl?: string },
): FormattedAlertEmail => {
  const envTag = payload.environment === undefined ? "" : ` [${payload.environment}]`
  const conditionText = describeCondition(payload.condition)
  const subject = sanitizeEmailSubject(
    `[Watchpost]${envTag} ${payload.rule.name} - ${conditionText}`,
  )
  const firedAtIso = new Date(payload.fired_at * 1000).toISOString()
  const baseUrl = options?.consoleUrl === undefined ? "" : stripTrailingSlashes(options.consoleUrl)
  const issueLink =
    baseUrl === ""
      ? undefined
      : `${baseUrl}/issues/${payload.issue_id}?projectId=${encodeURIComponent(payload.project_id)}`

  const bodyLines = [
    "Watchpost 告警通知",
    "",
    `规则: ${payload.rule.name}`,
    `项目: ${payload.project_id}`,
    ...(payload.environment === undefined ? [] : [`环境: ${payload.environment}`]),
    `条件: ${conditionText}`,
    `观测值: ${payload.observed}`,
    `Issue: ${payload.issue_id}`,
    `事件: ${payload.event_id}`,
    `触发时间: ${firedAtIso}`,
    ...(issueLink === undefined ? [] : ["", `查看详情: ${issueLink}`]),
  ]

  return { subject, text: bodyLines.join("\n") }
}
