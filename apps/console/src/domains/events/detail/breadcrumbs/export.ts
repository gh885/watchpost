import { epochSecondsToDate } from "@watchpost/contract"
import { Option } from "effect"

import type { BreadcrumbView } from "./parse.ts"

const escapeMarkdownCell = (value: string): string =>
  value.replaceAll("\\", "\\\\").replaceAll("|", "\\|").replaceAll("\n", " ")

export const formatBreadcrumbsAsText = (crumbs: readonly BreadcrumbView[]): string =>
  crumbs
    .map((crumb) => {
      const lines: string[] = []
      Option.match(crumb.timestamp, {
        onNone: () => undefined,
        onSome: (timestamp) => {
          lines.push(`Timestamp: ${epochSecondsToDate(timestamp).toISOString()}`)
        },
      })
      lines.push(`Type: ${crumb.type}`)
      Option.match(crumb.category, {
        onNone: () => undefined,
        onSome: (category) => {
          lines.push(`Category: ${category}`)
        },
      })
      lines.push(`Level: ${Option.getOrElse(crumb.level, () => "")}`)
      Option.match(crumb.message, {
        onNone: () => undefined,
        onSome: (message) => {
          lines.push(`Message: ${message}`)
        },
      })
      Option.match(crumb.data, {
        onNone: () => undefined,
        onSome: (data) => {
          lines.push(`Data: ${JSON.stringify(data)}`)
        },
      })
      return lines.join("\n")
    })
    .join("\n\n")

export const formatBreadcrumbsAsMarkdown = (crumbs: readonly BreadcrumbView[]): string => {
  const header = "| Timestamp | Type | Category | Level | Message | Data |"
  const separator = "|-----------|------|----------|-------|---------|------|"
  const rows = crumbs.map((crumb) => {
    const timestamp = Option.match(crumb.timestamp, {
      onNone: () => "",
      onSome: (value) => epochSecondsToDate(value).toISOString(),
    })
    const category = Option.getOrElse(crumb.category, () => "")
    const level = Option.getOrElse(crumb.level, () => "")
    const message = escapeMarkdownCell(Option.getOrElse(crumb.message, () => ""))
    const data = Option.match(crumb.data, {
      onNone: () => "",
      onSome: (value) => escapeMarkdownCell(JSON.stringify(value)),
    })
    return `| ${timestamp} | ${crumb.type} | ${category} | ${level} | ${message} | ${data} |`
  })
  return [header, separator, ...rows].join("\n")
}
