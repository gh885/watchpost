import { IconCheckmark } from "@sentry/icons/checkmark"
import { IconChevron } from "@sentry/icons/chevron"
import { IconClock } from "@sentry/icons/clock"
import { IconClose } from "@sentry/icons/close"
import { IconCode } from "@sentry/icons/code"
import { IconCopy } from "@sentry/icons/copy"
import { IconCursorArrow } from "@sentry/icons/cursorArrow"
import { IconEllipsis } from "@sentry/icons/ellipsis"
import { IconFilter } from "@sentry/icons/filter"
import { IconFire } from "@sentry/icons/fire"
import { IconFix } from "@sentry/icons/fix"
import { IconInfo } from "@sentry/icons/info"
import { IconLocation } from "@sentry/icons/location"
import { IconMobile } from "@sentry/icons/mobile"
import { IconRefresh } from "@sentry/icons/refresh"
import { IconSearch } from "@sentry/icons/search"
import { IconSort } from "@sentry/icons/sort"
import { IconSpan } from "@sentry/icons/span"
import { IconStack } from "@sentry/icons/stack"
import { IconTimer } from "@sentry/icons/timer"
import { IconUser } from "@sentry/icons/user"
import { IconWarning } from "@sentry/icons/warning"
import { IconWifi } from "@sentry/icons/wifi"
import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"
import type { TFunction } from "i18next"
import { type ReactNode, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  breadcrumbsFrom,
  virtualBreadcrumbFrom,
  type BreadcrumbView,
} from "#/domains/issues/detail/event-view.ts"
import { EventSection } from "#/domains/issues/detail/EventSection.tsx"
import { EventMenuChoice } from "#/domains/issues/detail/MenuChoice.tsx"
import { copyWithToast } from "#/shared/lib/clipboard.ts"
import {
  Button,
  Drawer,
  DrawerContent,
  DrawerTitle,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/index.ts"

type BreadcrumbSort = "newest" | "oldest"
type BreadcrumbTimeDisplay = "absolute" | "relative"

type FilterOption =
  | { readonly kind: "type"; readonly value: string; readonly type: string; readonly label: string }
  | {
      readonly kind: "level"
      readonly value: string
      readonly level: string
      readonly label: string
    }

const filterTypeKey = (type: string): string => {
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

const typeFilterLabel = (type: string, t: TFunction<"issues">): string => {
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

const crumbTitle = (crumb: BreadcrumbView, t: TFunction<"issues">): string => {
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

function TypeIcon({ type }: { readonly type: string }) {
  switch (type) {
    case "user":
      return <IconUser size="xs" aria-hidden="true" />
    case "ui":
      return <IconCursorArrow size="xs" aria-hidden="true" />
    case "navigation":
      return <IconLocation size="xs" aria-hidden="true" />
    case "debug":
      return <IconFix size="xs" aria-hidden="true" />
    case "info":
      return <IconInfo size="xs" aria-hidden="true" />
    case "error":
      return <IconFire size="xs" aria-hidden="true" />
    case "http":
      return <IconSort size="xs" rotated aria-hidden="true" />
    case "warning":
      return <IconWarning size="xs" aria-hidden="true" />
    case "query":
      return <IconStack size="xs" aria-hidden="true" />
    case "system":
    case "device":
      return <IconMobile size="xs" aria-hidden="true" />
    case "session":
      return <IconRefresh size="xs" aria-hidden="true" />
    case "transaction":
      return <IconSpan size="xs" aria-hidden="true" />
    case "network":
    case "connectivity":
      return <IconWifi size="xs" aria-hidden="true" />
    default:
      return <IconCode size="xs" aria-hidden="true" />
  }
}

const formatAbsoluteTimestamp = (timestamp: number, locale: string): string =>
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

const formatCrumbTimestamp = (
  timestamp: number,
  locale: string,
  display: BreadcrumbTimeDisplay,
  startTimestamp: number | null,
): string =>
  display === "relative"
    ? formatDuration((timestamp - (startTimestamp ?? timestamp)) * 1000)
    : formatAbsoluteTimestamp(timestamp, locale)

const isValidUrl = (value: string): boolean => {
  try {
    const parsed = new URL(value)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}

const cleanBreadcrumbData = (data: Readonly<Record<string, unknown>>): Record<string, unknown> => {
  const cleaned = { ...data }
  Reflect.deleteProperty(cleaned, "__span")
  return cleaned
}

const shouldCollapseData = (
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

const formatExceptionValue = (value: unknown): string => {
  if (value === null || value === undefined) return ""
  if (Array.isArray(value)) return value.map(formatExceptionValue).join(", ")
  if (typeof value === "object") return JSON.stringify(value)
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return value.toString()
  }
  return ""
}

const isPlainContainer = (
  value: unknown,
): value is Readonly<Record<string, unknown>> | readonly unknown[] =>
  typeof value === "object" && value !== null

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  isPlainContainer(value) && !Array.isArray(value)

const EMPTY_RECORD: Readonly<Record<string, unknown>> = {}

type StructuredEntry = {
  readonly key: string | null
  readonly value: unknown
}

const structuredEntries = (value: unknown): readonly StructuredEntry[] => {
  if (Array.isArray(value)) {
    const items: readonly unknown[] = value
    return items.map((entry) => ({ key: null, value: entry }))
  }
  if (!isRecord(value)) return []
  return Object.keys(value)
    .toSorted((left, right) =>
      left.localeCompare(right, undefined, { sensitivity: "base", numeric: true }),
    )
    .map((key) => ({ key, value: value[key] }))
}

const structuredEntryKey = (entry: StructuredEntry, index: number): string =>
  `${index}-${entry.key ?? ""}-${typeof entry.value === "string" ? entry.value : typeof entry.value}`

function StructuredValue({
  value,
  depth,
  maxDepth,
  base = false,
}: {
  readonly value: unknown
  readonly depth: number
  readonly maxDepth: number
  readonly base?: boolean
}) {
  const { t } = useTranslation("issues")
  const [expanded, setExpanded] = useState(depth < maxDepth)
  if (!isPlainContainer(value)) {
    if (value === null) {
      return (
        <span className="console-issue-detail-breadcrumbs-json-property">
          {JSON.stringify(value)}
        </span>
      )
    }
    if (typeof value === "boolean") {
      return (
        <span className="console-issue-detail-breadcrumbs-json-property">
          {value ? "true" : "false"}
        </span>
      )
    }
    if (typeof value === "number") {
      return (
        <span className="console-issue-detail-breadcrumbs-json-property">
          {Number.isFinite(value) ? String(value) : "null"}
        </span>
      )
    }
    if (typeof value === "string") {
      return <span className="console-issue-detail-breadcrumbs-json-string">{`"${value}"`}</span>
    }
    return (
      <span className="console-issue-detail-breadcrumbs-json-property">
        {formatExceptionValue(value)}
      </span>
    )
  }
  const entries = structuredEntries(value)
  const isArray = Array.isArray(value)
  const open = isArray ? "[" : "{"
  const close = isArray ? "]" : "}"
  if (entries.length === 0) {
    return (
      <span className="console-issue-detail-breadcrumbs-json-punct">
        {open}
        {close}
      </span>
    )
  }
  return (
    <span className="console-issue-detail-breadcrumbs-json-container" data-base={base || undefined}>
      <button
        type="button"
        className="console-issue-detail-breadcrumbs-json-toggle"
        aria-label={expanded ? t("detail.breadcrumbs.collapse") : t("detail.breadcrumbs.expand")}
        onClick={() => {
          setExpanded((openState) => !openState)
        }}
      >
        <IconChevron direction={expanded ? "down" : "right"} aria-hidden="true" />
      </button>
      <span className="console-issue-detail-breadcrumbs-json-punct">{open}</span>
      {expanded ? (
        <div className="console-issue-detail-breadcrumbs-json-children">
          {entries.map((entry, index) => (
            <div key={structuredEntryKey(entry, index)}>
              {entry.key !== null && (
                <>
                  <span className="console-issue-detail-breadcrumbs-json-key">{entry.key}</span>
                  <span className="console-issue-detail-breadcrumbs-json-punct">: </span>
                </>
              )}
              <StructuredValue value={entry.value} depth={depth + 1} maxDepth={maxDepth} />
              {index < entries.length - 1 && (
                <span className="console-issue-detail-breadcrumbs-json-punct">,</span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <button
          type="button"
          className="console-issue-detail-breadcrumbs-json-count"
          onClick={() => {
            setExpanded(true)
          }}
        >
          {t("detail.breadcrumbs.itemsCount", { count: entries.length })}
        </button>
      )}
      <span className="console-issue-detail-breadcrumbs-json-punct">{close}</span>
    </span>
  )
}

function DataBlock({
  value,
  maxDepth,
}: {
  readonly value: Readonly<Record<string, unknown>>
  readonly maxDepth: number
}) {
  const cleaned = cleanBreadcrumbData(value)
  if (Object.keys(cleaned).length === 0) return null
  return (
    <div className="console-issue-detail-breadcrumbs-data">
      <StructuredValue value={cleaned} depth={0} maxDepth={maxDepth} base />
    </div>
  )
}

function MessageText({ children }: { readonly children: ReactNode }) {
  return <div className="console-issue-detail-breadcrumbs-message">{children}</div>
}

function nonEmptyRecord(
  record: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> | undefined {
  return Object.keys(record).length > 0 ? record : undefined
}

function HttpCrumbContent({
  crumb,
  data,
  message,
  maxDepth,
}: {
  readonly crumb: BreadcrumbView
  readonly data: Option.Option<Readonly<Record<string, unknown>>>
  readonly message: ReactNode
  readonly maxDepth: number
}) {
  const record = Option.getOrElse(data, () => EMPTY_RECORD)
  const { method, url, status_code: statusCode, ...otherData } = record
  const showUrlLink = typeof url === "string" && isValidUrl(url)
  const hasHttpLine = method !== undefined || url !== undefined || statusCode !== undefined
  const other = nonEmptyRecord(otherData)
  return (
    <>
      {message}
      {hasHttpLine && (
        <MessageText>
          {method !== undefined && `${formatExceptionValue(method)}: `}
          {typeof url === "string" ? (
            showUrlLink ? (
              <a
                className="console-issue-detail-breadcrumbs-url"
                href={url}
                target="_blank"
                rel="noreferrer"
              >
                {url}
              </a>
            ) : (
              url
            )
          ) : (
            formatExceptionValue(url)
          )}
          {statusCode !== undefined && ` [${formatExceptionValue(statusCode)}]`}
        </MessageText>
      )}
      {other !== undefined && (
        <DataBlock value={other} maxDepth={shouldCollapseData(crumb, other) ? 0 : maxDepth} />
      )}
    </>
  )
}

function ExceptionCrumbContent({
  data,
  message,
  maxDepth,
}: {
  readonly data: Option.Option<Readonly<Record<string, unknown>>>
  readonly message: ReactNode
  readonly maxDepth: number
}) {
  const record = Option.getOrElse(data, () => EMPTY_RECORD)
  const { type, value, ...otherData } = record
  const hasValue = value !== null && value !== undefined && value !== ""
  const formatted = hasValue ? formatExceptionValue(value) : ""
  const hasExceptionLine = type !== undefined || hasValue
  const other = nonEmptyRecord(otherData)
  return (
    <>
      {hasExceptionLine && (
        <MessageText>
          {type === undefined ? null : formatExceptionValue(type)}
          {type !== undefined && hasValue ? ": " : null}
          {hasValue ? formatted : null}
        </MessageText>
      )}
      {message}
      {other !== undefined && <DataBlock value={other} maxDepth={maxDepth} />}
    </>
  )
}

function DefaultCrumbContent({
  crumb,
  data,
  message,
  maxDepth,
}: {
  readonly crumb: BreadcrumbView
  readonly data: Option.Option<Readonly<Record<string, unknown>>>
  readonly message: ReactNode
  readonly maxDepth: number
}) {
  return (
    <>
      {message}
      {Option.match(data, {
        onNone: () => null,
        onSome: (value) => (
          <DataBlock value={value} maxDepth={shouldCollapseData(crumb, value) ? 0 : maxDepth} />
        ),
      })}
    </>
  )
}

function CrumbContent({
  crumb,
  fullyExpanded,
}: {
  readonly crumb: BreadcrumbView
  readonly fullyExpanded: boolean
}) {
  const message = Option.match(crumb.message, {
    onNone: () => null,
    onSome: (text) => <MessageText>{text}</MessageText>,
  })
  const data = Option.map(crumb.data, cleanBreadcrumbData)
  const maxDepth = fullyExpanded ? Number.POSITIVE_INFINITY : 1
  if (crumb.type === "http") {
    return <HttpCrumbContent crumb={crumb} data={data} message={message} maxDepth={maxDepth} />
  }
  if (crumb.type === "warning" || crumb.type === "error") {
    return <ExceptionCrumbContent data={data} message={message} maxDepth={maxDepth} />
  }
  return <DefaultCrumbContent crumb={crumb} data={data} message={message} maxDepth={maxDepth} />
}

function CrumbTimestamp({
  crumb,
  locale,
  timeDisplay,
  startTimestamp,
  label,
}: {
  readonly crumb: BreadcrumbView
  readonly locale: string
  readonly timeDisplay: BreadcrumbTimeDisplay
  readonly startTimestamp: number | null
  readonly label: string
}) {
  return Option.match(crumb.timestamp, {
    onNone: () => null,
    onSome: (timestamp) => (
      <Tooltip>
        <TooltipTrigger
          render={<span className="console-issue-detail-breadcrumbs-timestamp-text" />}
        >
          {formatCrumbTimestamp(timestamp, locale, timeDisplay, startTimestamp)}
        </TooltipTrigger>
        <TooltipContent>
          <div className="console-issue-detail-breadcrumbs-timestamp-tooltip">
            <span>{label}</span>
            <span className="console-issue-detail-breadcrumbs-timestamp-tooltip-value">
              {formatAbsoluteTimestamp(timestamp, locale)}
            </span>
          </div>
        </TooltipContent>
      </Tooltip>
    ),
  })
}

function BreadcrumbRow({
  crumb,
  locale,
  timeDisplay,
  startTimestamp,
  fullyExpanded,
  occurredLabel,
  maskLine,
}: {
  readonly crumb: BreadcrumbView
  readonly locale: string
  readonly timeDisplay: BreadcrumbTimeDisplay
  readonly startTimestamp: number | null
  readonly fullyExpanded: boolean
  readonly occurredLabel: string
  readonly maskLine: boolean
}) {
  const { t } = useTranslation("issues")
  const level = Option.getOrElse(crumb.level, () => undefined)
  return (
    <div
      className="console-issue-detail-breadcrumbs-row"
      data-type={crumb.type}
      data-level={level}
      data-virtual={crumb.virtual || undefined}
      data-mask-line={maskLine || undefined}
    >
      <div className="console-issue-detail-breadcrumbs-icon">
        <TypeIcon type={crumb.type} />
      </div>
      <div className="console-issue-detail-breadcrumbs-title-row">
        <div className="console-issue-detail-breadcrumbs-title">
          <div>
            <span className="console-issue-detail-breadcrumbs-text">{crumbTitle(crumb, t)}</span>
            {crumb.virtual && (
              <p className="console-issue-detail-breadcrumbs-subtitle">
                {` - ${t("detail.breadcrumbs.thisEvent")}`}
              </p>
            )}
          </div>
          {level !== undefined && (
            <div className="console-issue-detail-breadcrumbs-level" data-level={level}>
              {level}
            </div>
          )}
        </div>
      </div>
      <div className="console-issue-detail-breadcrumbs-timestamp">
        <CrumbTimestamp
          crumb={crumb}
          locale={locale}
          timeDisplay={timeDisplay}
          startTimestamp={startTimestamp}
          label={occurredLabel}
        />
      </div>
      <div className="console-issue-detail-breadcrumbs-content">
        <CrumbContent crumb={crumb} fullyExpanded={fullyExpanded} />
      </div>
    </div>
  )
}

function BreadcrumbTimeline({
  crumbs,
  locale,
  timeDisplay,
  fullyExpanded,
  continueLine,
}: {
  readonly crumbs: readonly BreadcrumbView[]
  readonly locale: string
  readonly timeDisplay: BreadcrumbTimeDisplay
  readonly fullyExpanded: boolean
  readonly continueLine: boolean
}) {
  const { t } = useTranslation("issues")
  const startTimestamp =
    timeDisplay === "relative"
      ? Option.match(crumbs[0]?.timestamp ?? Option.none(), {
          onNone: () => null,
          onSome: (value) => value,
        })
      : null
  const occurredLabel = t("detail.breadcrumbs.occurred")
  return (
    <div
      className="console-issue-detail-breadcrumbs-timeline"
      data-continue-line={continueLine || undefined}
    >
      {crumbs.map((crumb, index) => (
        <BreadcrumbRow
          key={crumb.id}
          crumb={crumb}
          locale={locale}
          timeDisplay={timeDisplay}
          startTimestamp={startTimestamp}
          fullyExpanded={fullyExpanded}
          occurredLabel={occurredLabel}
          maskLine={!continueLine && index === crumbs.length - 1}
        />
      ))}
    </div>
  )
}

const escapeMarkdownCell = (value: string): string =>
  value.replaceAll("\\", "\\\\").replaceAll("|", "\\|").replaceAll("\n", " ")

const formatBreadcrumbsAsText = (crumbs: readonly BreadcrumbView[]): string =>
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

const formatBreadcrumbsAsMarkdown = (crumbs: readonly BreadcrumbView[]): string => {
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

function CopyDropdown({
  crumbs,
  size,
}: {
  readonly crumbs: readonly BreadcrumbView[]
  readonly size: "sm" | "default"
}) {
  const { t } = useTranslation("issues")
  const copy = (text: string) => {
    void copyWithToast(text, t("feed.copied"), t("feed.copyError"))
  }
  const iconClassName = size === "sm" ? "size-3" : "size-4"
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button size={size} variant="outline" aria-label={t("detail.event.copyAs")} />}
      >
        <span className="flex items-center gap-1.5">
          <IconCopy aria-hidden="true" className={iconClassName} />
          {t("detail.event.copyAs")}
          <IconChevron direction="down" aria-hidden="true" className="size-3" />
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6}>
        <div className="console-issue-detail-stack-menu">
          <DropdownMenuItem
            onClick={() => {
              copy(formatBreadcrumbsAsMarkdown(crumbs))
            }}
          >
            {t("detail.copyAs.markdown")}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              copy(formatBreadcrumbsAsText(crumbs))
            }}
          >
            {t("detail.event.copyAsText")}
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function FilterOptionRow({
  option,
  selected,
  onToggle,
}: {
  readonly option: FilterOption
  readonly selected: boolean
  readonly onToggle: (value: string, checked: boolean) => void
}) {
  return (
    <li>
      <DropdownMenuCheckboxItem
        checked={selected}
        onCheckedChange={(checked) => {
          onToggle(option.value, checked)
        }}
      >
        <span
          className="console-issue-detail-breadcrumbs-filter-check"
          data-checked={selected || undefined}
        >
          {selected && <IconCheckmark aria-hidden="true" />}
        </span>
        {option.kind === "type" ? (
          <>
            <span className="console-issue-detail-breadcrumbs-type-icon" data-type={option.type}>
              <TypeIcon type={option.type} />
            </span>
            <span>{option.label}</span>
          </>
        ) : (
          <span className="console-issue-detail-breadcrumbs-filter-level" data-level={option.level}>
            {option.label}
          </span>
        )}
      </DropdownMenuCheckboxItem>
    </li>
  )
}

function FilterMenu({
  options,
  filters,
  onToggle,
  onClear,
}: {
  readonly options: readonly FilterOption[]
  readonly filters: readonly string[]
  readonly onToggle: (value: string, checked: boolean) => void
  readonly onClear: () => void
}) {
  const { t } = useTranslation("issues")
  const typeOptions = options.filter((option) => option.kind === "type")
  const levelOptions = options.filter((option) => option.kind === "level")
  const selectedFilters = new Set(filters)
  return (
    <DropdownMenuContent align="end" sideOffset={6}>
      <div className="console-issue-detail-breadcrumbs-filter-menu">
        <div className="console-issue-detail-breadcrumbs-filter-header">
          <span>{t("detail.breadcrumbs.filterBy")}</span>
          <button
            type="button"
            className="console-issue-detail-breadcrumbs-filter-clear"
            disabled={filters.length === 0}
            onClick={onClear}
          >
            {t("detail.breadcrumbs.clear")}
          </button>
        </div>
        <hr className="console-issue-detail-breadcrumbs-filter-separator" />
        <ul className="console-issue-detail-breadcrumbs-filter-list">
          {typeOptions.length > 0 && (
            <li>
              <div className="console-issue-detail-breadcrumbs-filter-section">
                {t("detail.breadcrumbs.types")}
              </div>
              <ul className="console-issue-detail-breadcrumbs-filter-options">
                {typeOptions.map((option) => (
                  <FilterOptionRow
                    key={option.value}
                    option={option}
                    selected={selectedFilters.has(option.value)}
                    onToggle={onToggle}
                  />
                ))}
              </ul>
            </li>
          )}
          {levelOptions.length > 0 && (
            <li>
              <div className="console-issue-detail-breadcrumbs-filter-section">
                {t("detail.breadcrumbs.levels")}
              </div>
              <ul className="console-issue-detail-breadcrumbs-filter-options">
                {levelOptions.map((option) => (
                  <FilterOptionRow
                    key={option.value}
                    option={option}
                    selected={selectedFilters.has(option.value)}
                    onToggle={onToggle}
                  />
                ))}
              </ul>
            </li>
          )}
        </ul>
      </div>
    </DropdownMenuContent>
  )
}

function BreadcrumbsDrawer({
  open,
  onOpenChange,
  focusSearch,
  crumbs,
  locale,
  sort,
  onSortChange,
  timeDisplay,
  onTimeDisplayChange,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly focusSearch: boolean
  readonly crumbs: readonly BreadcrumbView[]
  readonly locale: string
  readonly sort: BreadcrumbSort
  readonly onSortChange: (sort: BreadcrumbSort) => void
  readonly timeDisplay: BreadcrumbTimeDisplay
  readonly onTimeDisplayChange: (display: BreadcrumbTimeDisplay) => void
}) {
  const { t } = useTranslation("issues")
  const [search, setSearch] = useState("")
  const [filters, setFilters] = useState<readonly string[]>([])
  const searchRef = useRef<HTMLInputElement>(null)

  const filterOptions = useMemo<readonly FilterOption[]>(() => {
    const types = [...new Set(crumbs.map((crumb) => filterTypeKey(crumb.type)))].toSorted(
      (left, right) => typeFilterLabel(left, t).localeCompare(typeFilterLabel(right, t)),
    )
    const levels = [
      ...new Set(
        crumbs.flatMap((crumb) => (Option.isSome(crumb.level) ? [crumb.level.value] : [])),
      ),
    ].toSorted((left, right) => left.localeCompare(right))
    return [
      ...types.map((type): FilterOption => ({
        kind: "type",
        value: `type-${type}`,
        type,
        label: typeFilterLabel(type, t),
      })),
      ...levels.map((level): FilterOption => ({
        kind: "level",
        value: `level-${level}`,
        level,
        label: level,
      })),
    ]
  }, [crumbs, t])

  const displayCrumbs = useMemo(() => {
    const ordered = sort === "oldest" ? crumbs : crumbs.toReversed()
    const typeFilters = new Set(
      filters.filter((filter) => filter.startsWith("type-")).map((filter) => filter.slice(5)),
    )
    const levelFilters = new Set(
      filters.filter((filter) => filter.startsWith("level-")).map((filter) => filter.slice(6)),
    )
    const filtered = ordered.filter((crumb) => {
      if (typeFilters.size > 0 && !typeFilters.has(filterTypeKey(crumb.type))) return false
      if (levelFilters.size > 0) {
        if (Option.isNone(crumb.level) || !levelFilters.has(crumb.level.value)) return false
      }
      return true
    })
    const term = search.trim().toLowerCase()
    if (term === "") return filtered
    return filtered.filter((crumb) => {
      const parts = [
        crumb.type,
        Option.getOrElse(crumb.category, () => ""),
        Option.getOrElse(crumb.message, () => ""),
        Option.getOrElse(crumb.level, () => ""),
        Option.match(crumb.data, {
          onNone: () => "",
          onSome: (data) => JSON.stringify(data),
        }),
        Option.match(crumb.timestamp, {
          onNone: () => "",
          onSome: (value) => new Date(value * 1000).toISOString(),
        }),
      ]
      return parts.join(" ").toLowerCase().includes(term)
    })
  }, [crumbs, sort, filters, search])

  const toggleFilter = (value: string, checked: boolean) => {
    setFilters((current) =>
      checked ? [...current, value] : current.filter((entry) => entry !== value),
    )
  }

  return (
    <Drawer
      open={open}
      modal={false}
      swipeDirection="right"
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onOpenChange(false)
      }}
    >
      <DrawerContent initialFocus={focusSearch ? () => searchRef.current : undefined}>
        <div className="console-issue-detail-breadcrumbs-drawer flex min-h-0 flex-1 flex-col">
          <header className="console-issue-detail-breadcrumbs-drawer-header">
            <button
              type="button"
              className="console-issue-detail-breadcrumbs-drawer-close"
              aria-label={t("detail.breadcrumbs.close")}
              onClick={() => {
                onOpenChange(false)
              }}
            >
              <IconClose aria-hidden="true" size="xs" />
              <span>{t("detail.breadcrumbs.close")}</span>
            </button>
            <div
              className="console-issue-detail-breadcrumbs-drawer-header-bar"
              aria-hidden="true"
            />
            <DrawerTitle>{t("detail.event.breadcrumbs")}</DrawerTitle>
          </header>
          <div className="console-issue-detail-breadcrumbs-drawer-toolbar">
            <div className="console-issue-detail-breadcrumbs-search">
              <input
                ref={searchRef}
                className="console-issue-detail-breadcrumbs-search-input"
                aria-label={t("detail.breadcrumbs.searchAll")}
                placeholder={t("detail.breadcrumbs.filterPlaceholder")}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                }}
              />
              <span className="console-issue-detail-breadcrumbs-search-trailing" aria-hidden="true">
                <IconSearch size="xs" />
              </span>
            </div>
            <div className="console-issue-detail-breadcrumbs-drawer-actions">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("detail.breadcrumbs.filterAll")}
                      title={t("detail.breadcrumbs.filter")}
                    />
                  }
                >
                  <span className="console-issue-detail-breadcrumbs-tool-icon">
                    <IconFilter aria-hidden="true" size="sm" />
                    {filters.length > 0 && <span>{filters.length}</span>}
                  </span>
                </DropdownMenuTrigger>
                <FilterMenu
                  options={filterOptions}
                  filters={filters}
                  onToggle={toggleFilter}
                  onClear={() => {
                    setFilters([])
                  }}
                />
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("detail.breadcrumbs.sortAll")}
                      title={t("detail.breadcrumbs.sort")}
                    />
                  }
                >
                  <IconSort aria-hidden="true" size="sm" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={6}>
                  <div className="console-issue-detail-stack-menu">
                    <EventMenuChoice
                      selected={sort === "newest"}
                      onClick={() => {
                        onSortChange("newest")
                      }}
                    >
                      {t("detail.breadcrumbs.newest")}
                    </EventMenuChoice>
                    <EventMenuChoice
                      selected={sort === "oldest"}
                      onClick={() => {
                        onSortChange("oldest")
                      }}
                    >
                      {t("detail.breadcrumbs.oldest")}
                    </EventMenuChoice>
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("detail.breadcrumbs.timeAll")}
                      title={t("detail.breadcrumbs.timeFormat")}
                    />
                  }
                >
                  {timeDisplay === "absolute" ? (
                    <IconClock aria-hidden="true" size="sm" />
                  ) : (
                    <IconTimer aria-hidden="true" size="sm" />
                  )}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={6}>
                  <div className="console-issue-detail-stack-menu">
                    <EventMenuChoice
                      selected={timeDisplay === "relative"}
                      onClick={() => {
                        onTimeDisplayChange("relative")
                      }}
                    >
                      {t("detail.breadcrumbs.relative")}
                    </EventMenuChoice>
                    <EventMenuChoice
                      selected={timeDisplay === "absolute"}
                      onClick={() => {
                        onTimeDisplayChange("absolute")
                      }}
                    >
                      {t("detail.breadcrumbs.absolute")}
                    </EventMenuChoice>
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
              <CopyDropdown crumbs={displayCrumbs} size="default" />
            </div>
          </div>
          <aside className="console-issue-detail-breadcrumbs-drawer-body">
            {displayCrumbs.length === 0 ? (
              <div className="console-issue-detail-breadcrumbs-empty">
                <span>{t("detail.breadcrumbs.empty")}</span>
                <button
                  type="button"
                  className="console-issue-detail-breadcrumbs-empty-action"
                  onClick={() => {
                    setFilters([])
                    setSearch("")
                  }}
                >
                  {t("detail.breadcrumbs.clearFilters")}
                </button>
              </div>
            ) : (
              <BreadcrumbTimeline
                crumbs={displayCrumbs}
                locale={locale}
                timeDisplay={timeDisplay}
                fullyExpanded
                continueLine={false}
              />
            )}
          </aside>
        </div>
      </DrawerContent>
    </Drawer>
  )
}

export function IssueBreadcrumbs({ event }: { readonly event: StoredEvent }) {
  const { t, i18n } = useTranslation("issues")
  const [sort, setSort] = useState<BreadcrumbSort>("newest")
  const [timeDisplay, setTimeDisplay] = useState<BreadcrumbTimeDisplay>("absolute")
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [focusSearch, setFocusSearch] = useState(false)
  const crumbs = useMemo(() => {
    const raw = breadcrumbsFrom(event.raw)
    const virtual = virtualBreadcrumbFrom(event)
    return Option.isSome(virtual) ? [...raw, virtual.value] : raw
  }, [event])

  if (crumbs.length === 0) return null

  const ordered = sort === "oldest" ? crumbs : crumbs.toReversed()
  const summaryLimit = crumbs.length <= 6 ? 6 : 5
  const summary = ordered.slice(0, summaryLimit)
  const hiddenCount = crumbs.length - summary.length
  const nextTimeDisplay: BreadcrumbTimeDisplay =
    timeDisplay === "absolute" ? "relative" : "absolute"
  const timeToggleLabel =
    nextTimeDisplay === "relative"
      ? t("detail.breadcrumbs.timeToRelative")
      : t("detail.breadcrumbs.timeToAbsolute")

  return (
    <>
      <EventSection
        id="breadcrumbs"
        title={t("detail.event.breadcrumbs")}
        actions={
          <>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={t("detail.breadcrumbs.openSearch")}
              onClick={() => {
                setFocusSearch(true)
                setDrawerOpen(true)
              }}
            >
              <IconSearch aria-hidden="true" size="xs" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={timeToggleLabel}
              title={timeToggleLabel}
              onClick={() => {
                setTimeDisplay(nextTimeDisplay)
              }}
            >
              {timeDisplay === "absolute" ? (
                <IconClock aria-hidden="true" size="xs" />
              ) : (
                <IconTimer aria-hidden="true" size="xs" />
              )}
            </Button>
            <CopyDropdown crumbs={crumbs} size="sm" />
          </>
        }
      >
        <div>
          <BreadcrumbTimeline
            crumbs={summary}
            locale={i18n.language}
            timeDisplay={timeDisplay}
            fullyExpanded={false}
            continueLine
          />
          <div className="console-issue-detail-breadcrumbs-view-all">
            <IconEllipsis
              className="console-issue-detail-breadcrumbs-view-all-icon"
              aria-hidden="true"
            />
            <div>
              <Button
                size="default"
                variant="outline"
                onClick={() => {
                  setFocusSearch(false)
                  setDrawerOpen(true)
                }}
              >
                {hiddenCount > 0
                  ? t("detail.breadcrumbs.viewMore", { count: hiddenCount })
                  : t("detail.breadcrumbs.expand")}
              </Button>
            </div>
          </div>
        </div>
      </EventSection>
      {drawerOpen && (
        <BreadcrumbsDrawer
          open
          onOpenChange={(open) => {
            setDrawerOpen(open)
            if (!open) setFocusSearch(false)
          }}
          focusSearch={focusSearch}
          crumbs={crumbs}
          locale={i18n.language}
          sort={sort}
          onSortChange={setSort}
          timeDisplay={timeDisplay}
          onTimeDisplayChange={setTimeDisplay}
        />
      )}
    </>
  )
}
