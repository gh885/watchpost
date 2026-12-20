import { Option } from "effect"
import type { TFunction } from "i18next"

import type { BreadcrumbView } from "#/domains/events/detail/event-view.ts"

export type BreadcrumbSort = "newest" | "oldest"
export type BreadcrumbTimeDisplay = "absolute" | "relative"

export type FilterOption =
  | { readonly kind: "type"; readonly value: string; readonly type: string; readonly label: string }
  | {
      readonly kind: "level"
      readonly value: string
      readonly level: string
      readonly label: string
    }

export const filterTypeKey = (type: string): string => {
  switch (type) {
    case "user":
    case "ui":
      return "ui"
    case "navigation":
    case "debug":
    case "info":
    case "error":
    case "http":
    case "warning":
    case "query":
    case "system":
    case "session":
    case "transaction":
    case "device":
    case "network":
    case "connectivity":
      return type
    default:
      return "default"
  }
}

export const typeFilterLabel = (type: string, t: TFunction<"issues">): string => {
  switch (type) {
    case "ui":
      return t("detail.breadcrumbs.type.ui")
    case "navigation":
      return t("detail.breadcrumbs.type.navigation")
    case "debug":
      return t("detail.breadcrumbs.type.debug")
    case "info":
      return t("detail.breadcrumbs.type.info")
    case "error":
      return t("detail.breadcrumbs.type.error")
    case "http":
      return t("detail.breadcrumbs.type.http")
    case "warning":
      return t("detail.breadcrumbs.type.warning")
    case "query":
      return t("detail.breadcrumbs.type.query")
    case "system":
      return t("detail.breadcrumbs.type.system")
    case "session":
      return t("detail.breadcrumbs.type.session")
    case "transaction":
      return t("detail.breadcrumbs.type.transaction")
    case "device":
      return t("detail.breadcrumbs.type.device")
    case "network":
      return t("detail.breadcrumbs.type.network")
    case "connectivity":
      return t("detail.breadcrumbs.type.connectivity")
    default:
      return t("detail.breadcrumbs.type.default")
  }
}

const titleCase = (value: string): string =>
  value
    .split(" ")
    .map((part) => (part === "" ? part : `${part.charAt(0).toUpperCase()}${part.slice(1)}`))
    .join(" ")

export const crumbTitle = (crumb: BreadcrumbView, t: TFunction<"issues">): string => {
  const category = Option.getOrElse(crumb.category, () => undefined)
  if (crumb.type === "default") {
    return category ?? t("detail.breadcrumbs.generic")
  }
  if (category === undefined) return t("detail.breadcrumbs.generic")
  if (category === "http" || category === "xhr") return category.toUpperCase()
  if (category === "ui.click") return t("detail.breadcrumbs.uiClick")
  if (category === "ui.input") return t("detail.breadcrumbs.uiInput")
  if (category === "exception") return t("detail.copyAs.exception")
  return titleCase(category.split(".").join(" "))
}

export const formatAbsoluteTimestamp = (timestamp: number, locale: string): string =>
  new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3,
    hour12: false,
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(new Date(timestamp * 1000))

const formatDuration = (milliseconds: number): string => {
  const rounded = Math.round(milliseconds)
  if (rounded === 0) return "0ms"
  const sign = rounded < 0 ? "-" : ""
  const absolute = Math.abs(rounded)
  const weeks = Math.floor(absolute / 604_800_000)
  const days = Math.floor((absolute % 604_800_000) / 86_400_000)
  const hours = Math.floor((absolute % 86_400_000) / 3_600_000)
  const minutes = Math.floor((absolute % 3_600_000) / 60_000)
  const seconds = Math.floor((absolute % 60_000) / 1000)
  const millis = absolute % 1000
  const parts: string[] = []
  if (weeks > 0) parts.push(`${weeks}wk`)
  if (days > 0) parts.push(`${days}d`)
  if (hours > 0) parts.push(`${hours}hr`)
  if (minutes > 0) parts.push(`${minutes}min`)
  if (seconds > 0) parts.push(`${seconds}s`)
  if (millis > 0 || parts.length === 0) parts.push(`${millis}ms`)
  return `${sign}${parts.join(" ")}`
}

export const formatCrumbTimestamp = (
  timestamp: number,
  locale: string,
  display: BreadcrumbTimeDisplay,
  startTimestamp: number | null,
): string =>
  display === "relative"
    ? formatDuration((timestamp - (startTimestamp ?? timestamp)) * 1000)
    : formatAbsoluteTimestamp(timestamp, locale)

export const isValidUrl = (value: string): boolean => {
  try {
    const parsed = new URL(value)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}

export const cleanBreadcrumbData = (
  data: Readonly<Record<string, unknown>>,
): Record<string, unknown> => {
  const cleaned = { ...data }
  Reflect.deleteProperty(cleaned, "__span")
  return cleaned
}

export const shouldCollapseData = (
  crumb: BreadcrumbView,
  data: Readonly<Record<string, unknown>>,
): boolean => {
  const keys = Object.keys(data)
  const onlyHas = (...allowed: readonly string[]): boolean => {
    const allowedSet = new Set(allowed)
    return keys.every((key) => allowedSet.has(key))
  }
  const category = Option.getOrElse(crumb.category, () => "")
  if (category === "console") {
    const args = data.arguments
    return (
      onlyHas("logger", "arguments") &&
      Array.isArray(args) &&
      args.every((arg) => typeof arg !== "object" || arg === null)
    )
  }
  if (category.startsWith("ui.")) return onlyHas("ui.component_name")
  if (crumb.type === "http") return onlyHas("request_body_size", "response_body_size")
  return false
}

export const formatExceptionValue = (value: unknown): string => {
  if (value === null || value === undefined) return ""
  if (Array.isArray(value)) return value.map(formatExceptionValue).join(", ")
  if (typeof value === "object") return JSON.stringify(value)
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return value.toString()
  }
  return ""
}

const escapeMarkdownCell = (value: string): string =>
  value.replaceAll("\\", "\\\\").replaceAll("|", "\\|").replaceAll("\n", " ")

export const formatBreadcrumbsAsText = (crumbs: readonly BreadcrumbView[]): string =>
  crumbs
    .map((crumb) => {
      const lines: string[] = []
      Option.match(crumb.timestamp, {
        onNone: () => undefined,
        onSome: (timestamp) => {
          lines.push(`Timestamp: ${new Date(timestamp * 1000).toISOString()}`)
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
      onSome: (value) => new Date(value * 1000).toISOString(),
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
