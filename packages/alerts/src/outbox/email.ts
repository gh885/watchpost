import { Option } from "effect"

import { AlertConditionSchema, type AlertCondition } from "../rule/model.ts"
import type { NotificationPayload } from "./model.ts"

export const sanitizeEmailSubject = (value: string): string =>
  value.replace(/[\r\n]+/gu, " ").trim()

export const buildConsoleUrl = (
  baseUrl: string | undefined,
  path: string,
  params?: Readonly<Record<string, string>>,
): string | undefined => {
  const normalized = baseUrl?.trim() ?? ""
  if (normalized === "") return undefined
  const base = URL.parse(normalized)
  if (base === null) return undefined
  base.pathname = `${base.pathname.replace(/\/+$/u, "")}/`
  const target = new URL(path.replace(/^\/+/u, ""), base)
  if (params !== undefined) {
    for (const [key, value] of Object.entries(params)) {
      target.searchParams.set(key, value)
    }
  }
  return target.href
}

const describeCondition = (condition: AlertCondition): string =>
  AlertConditionSchema.match(condition, {
    new_issue: () => "新 Issue 首次出现",
    regression: () => "已解决 Issue 回归",
    event_frequency: (frequency) =>
      `${frequency.window_seconds} 秒内事件数超过 ${frequency.threshold}`,
  })

export type FormattedAlertEmail = {
  readonly subject: string
  readonly text: string
}

export const formatAlertEmail = (
  payload: NotificationPayload,
  options?: { readonly consoleUrl?: string },
): FormattedAlertEmail => {
  const envTag = Option.isSome(payload.environment) ? ` [${payload.environment.value}]` : ""
  const conditionText = describeCondition(payload.condition)
  const subject = sanitizeEmailSubject(
    `[Watchpost]${envTag} ${payload.rule.name} - ${conditionText}`,
  )
  const firedAtIso = new Date(payload.fired_at * 1000).toISOString()
  const issueLink = buildConsoleUrl(
    options?.consoleUrl,
    `issues/${encodeURIComponent(payload.issue_id)}`,
    { projectId: payload.project_id },
  )

  const bodyLines = [
    "Watchpost 告警通知",
    "",
    `规则: ${payload.rule.name}`,
    `项目: ${payload.project_id}`,
  ]
  if (Option.isSome(payload.environment)) bodyLines.push(`环境: ${payload.environment.value}`)
  bodyLines.push(
    `条件: ${conditionText}`,
    `观测值: ${payload.observed}`,
    `Issue: ${payload.issue_id}`,
    `事件: ${payload.event_id}`,
    `触发时间: ${firedAtIso}`,
  )
  if (issueLink !== undefined) bodyLines.push("", `查看详情: ${issueLink}`)

  return { subject, text: bodyLines.join("\n") }
}
