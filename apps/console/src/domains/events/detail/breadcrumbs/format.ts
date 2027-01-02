import { epochSecondsToDate } from "@watchpost/contract"
import { intervalToDuration } from "date-fns"
import { Option } from "effect"
import type { TFunction } from "i18next"

import { formatUnknownValue } from "#/domains/events/detail/raw-fields.ts"
import { dateFormat } from "#/shared/format.ts"

import type { BreadcrumbView } from "./parse.ts"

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

type IssuesLabel = (t: TFunction<"issues">) => string

const typeLabels: Readonly<Record<string, IssuesLabel>> = {
  ui: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.ui"),
  navigation: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.navigation"),
  debug: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.debug"),
  info: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.info"),
  error: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.error"),
  http: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.http"),
  warning: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.warning"),
  query: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.query"),
  system: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.system"),
  session: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.session"),
  transaction: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.transaction"),
  device: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.device"),
  network: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.network"),
  connectivity: (t: TFunction<"issues">) => t("detail.breadcrumbs.type.connectivity"),
}

const defaultTypeLabel: IssuesLabel = (t: TFunction<"issues">) =>
  t("detail.breadcrumbs.type.default")

export const filterTypeKey = (type: string): string => {
  if (type === "user") return "ui"
  return Object.hasOwn(typeLabels, type) ? type : "default"
}

export const typeFilterLabel = (type: string, t: TFunction<"issues">): string => {
  const label = Object.hasOwn(typeLabels, type) ? typeLabels[type] : undefined
  return (label ?? defaultTypeLabel)(t)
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

const ABSOLUTE_TIMESTAMP_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  fractionalSecondDigits: 3,
  hour12: false,
  timeZone: "UTC",
  timeZoneName: "short",
}

export const formatAbsoluteTimestamp = (timestamp: number, locale: string): string =>
  dateFormat(locale, ABSOLUTE_TIMESTAMP_OPTIONS).format(epochSecondsToDate(timestamp))

const formatDuration = (milliseconds: number): string => {
  const rounded = Math.round(milliseconds)
  if (rounded === 0) return "0ms"
  const sign = rounded < 0 ? "-" : ""
  const absolute = Math.abs(rounded)
  const duration = intervalToDuration({ start: 0, end: absolute })
  const millis = absolute % 1000
  const days = duration.days ?? 0
  const weeks = Math.floor(days / 7)
  const remainingDays = days % 7
  const parts: string[] = []
  if ((duration.years ?? 0) > 0) parts.push(`${duration.years}yr`)
  if ((duration.months ?? 0) > 0) parts.push(`${duration.months}mo`)
  if (weeks > 0) parts.push(`${weeks}wk`)
  if (remainingDays > 0) parts.push(`${remainingDays}d`)
  if ((duration.hours ?? 0) > 0) parts.push(`${duration.hours}hr`)
  if ((duration.minutes ?? 0) > 0) parts.push(`${duration.minutes}min`)
  if ((duration.seconds ?? 0) > 0) parts.push(`${duration.seconds}s`)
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
  if (Array.isArray(value)) return value.map(formatExceptionValue).join(", ")
  return formatUnknownValue(value, { nullText: "" })
}
