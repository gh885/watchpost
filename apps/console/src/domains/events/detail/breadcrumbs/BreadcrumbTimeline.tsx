import { IconCode } from "@sentry/icons/code"
import { IconCursorArrow } from "@sentry/icons/cursorArrow"
import { IconFire } from "@sentry/icons/fire"
import { IconFix } from "@sentry/icons/fix"
import { IconInfo } from "@sentry/icons/info"
import { IconLocation } from "@sentry/icons/location"
import { IconMobile } from "@sentry/icons/mobile"
import { IconRefresh } from "@sentry/icons/refresh"
import { IconSort } from "@sentry/icons/sort"
import { IconSpan } from "@sentry/icons/span"
import { IconStack } from "@sentry/icons/stack"
import { IconUser } from "@sentry/icons/user"
import { IconWarning } from "@sentry/icons/warning"
import { IconWifi } from "@sentry/icons/wifi"
import { Option } from "effect"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import type { BreadcrumbView } from "#/domains/events/detail/event-view.ts"
import { StructuredValue } from "#/domains/events/detail/StructuredData.tsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/index.ts"

import {
  cleanBreadcrumbData,
  crumbTitle,
  formatAbsoluteTimestamp,
  formatCrumbTimestamp,
  formatExceptionValue,
  isValidUrl,
  shouldCollapseData,
  type BreadcrumbTimeDisplay,
} from "./format.ts"

const EMPTY_RECORD: Readonly<Record<string, unknown>> = {}

export function TypeIcon({ type }: { readonly type: string }) {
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

export function BreadcrumbTimeline({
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
