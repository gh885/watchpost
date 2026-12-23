import { Option } from "effect"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { isValidHttpUrl } from "#/domains/events/detail/raw-fields.ts"
import { StructuredValue } from "#/domains/events/detail/StructuredData.tsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.tsx"

import { TypeIcon } from "./BreadcrumbTypeIcon.tsx"
import {
  cleanBreadcrumbData,
  crumbTitle,
  formatAbsoluteTimestamp,
  formatCrumbTimestamp,
  formatExceptionValue,
  shouldCollapseData,
  type BreadcrumbTimeDisplay,
} from "./format.ts"
import type { BreadcrumbView } from "./parse.ts"

const EMPTY_RECORD: Readonly<Record<string, unknown>> = {}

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
  return (
    <div className="font-mono text-xs leading-snug font-normal break-all whitespace-pre-wrap text-foreground">
      {children}
    </div>
  )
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
  const showUrlLink = typeof url === "string" && isValidHttpUrl(url)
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
                className="break-all text-foreground underline decoration-dotted"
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
          render={<span className="inline-block underline decoration-border decoration-dashed" />}
        >
          {formatCrumbTimestamp(timestamp, locale, timeDisplay, startTimestamp)}
        </TooltipTrigger>
        <TooltipContent>
          <div className="flex flex-col gap-0.5 text-left text-xs leading-snug">
            <span>{label}</span>
            <span className="font-mono">{formatAbsoluteTimestamp(timestamp, locale)}</span>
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
      <div className="col-start-2 row-start-1 flex min-w-0 items-center gap-1">
        <div className="console-issue-detail-breadcrumbs-title">
          <div>
            <span className="break-all wrap-break-word">{crumbTitle(crumb, t)}</span>
            {crumb.virtual && (
              <p className="m-0 inline text-xs leading-snug font-normal">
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
      <div className="col-start-3 row-start-1 mr-2 min-w-12.5 text-right text-xs leading-snug font-normal text-muted-foreground">
        <CrumbTimestamp
          crumb={crumb}
          locale={locale}
          timeDisplay={timeDisplay}
          startTimestamp={startTimestamp}
          label={occurredLabel}
        />
      </div>
      <div className="col-span-2 col-start-2 row-start-2 mt-0.5 pb-2 text-xs leading-snug font-normal text-muted-foreground">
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
    timeDisplay === "relative" ? Option.getOrNull(crumbs[0]?.timestamp ?? Option.none()) : null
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
