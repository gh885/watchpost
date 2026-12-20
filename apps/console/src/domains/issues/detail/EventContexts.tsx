import { IconGlobe } from "@sentry/icons/globe"
import { IconMobile } from "@sentry/icons/mobile"
import { IconTerminal } from "@sentry/icons/terminal"
import { IconWindow } from "@sentry/icons/window"
import { Link } from "@tanstack/react-router"
import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"
import type { TFunction } from "i18next"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import {
  contextCardsFrom,
  isValidTraceId,
  type ContextCardView as ContextCardData,
  type ContextEntryView,
} from "#/domains/issues/detail/event-view.ts"
import { EventSection } from "#/domains/issues/detail/EventSection.tsx"
import {
  KeyValueCard,
  KeyValueRow,
  KeyValueValue,
  splitIntoColumns,
} from "#/domains/issues/detail/KeyValue.tsx"

const CONTEXT_TITLES: Readonly<Record<string, string>> = {
  response: "titleResponse",
  feedback: "titleFeedback",
  user: "titleUser",
  browser: "titleBrowser",
  runtime: "titleRuntime",
  os: "titleOs",
  app: "titleApp",
  device: "titleDevice",
  culture: "titleCulture",
  trace: "titleTrace",
  client_os: "titleClientOs",
  replay: "titleReplay",
  profile: "titleProfile",
  "Current Culture": "titleCulture",
}

const CONTEXT_LABELS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  user: {
    id: "labelId",
    username: "labelUsername",
    email: "labelEmail",
    ip_address: "labelIpAddress",
    name: "labelName",
    geo: "labelGeography",
  },
  browser: {
    name: "labelName",
    version: "labelVersion",
  },
  runtime: {
    name: "labelName",
    version: "labelVersion",
    build: "labelBuild",
    raw_description: "labelRawDescription",
  },
  os: {
    name: "labelName",
    version: "labelVersion",
    build: "labelBuild",
    kernel_version: "labelKernelVersion",
    rooted: "labelRooted",
    raw_description: "labelRawDescription",
  },
  app: {
    app_id: "labelId",
    start_time: "labelStartTime",
    device_app_hash: "labelDevice",
    build_type: "labelBuildType",
    app_identifier: "labelBuildId",
    app_name: "labelBuildName",
    app_version: "labelVersion",
    app_build: "labelAppBuild",
    in_foreground: "labelInForeground",
    app_memory: "labelMemoryUsage",
    free_memory: "labelFreeMemory",
  },
  device: {
    name: "labelName",
    family: "labelFamily",
    model: "labelModel",
    model_id: "labelModelId",
    cpu_description: "labelCpuDescription",
    arch: "labelArchitecture",
    battery_level: "labelBatteryLevel",
    battery_status: "labelBatteryStatus",
    orientation: "labelOrientation",
    memory_size: "labelMemorySize",
    free_memory: "labelFreeMemory",
    usable_memory: "labelUsableMemory",
    boot_time: "labelBootTime",
  },
  culture: {
    calendar: "labelCalendar",
    display_name: "labelDisplayName",
    locale: "labelLocale",
    is_24_hour_format: "labelUses24hFormat",
    timezone: "labelTimezone",
  },
  trace: {
    trace_id: "labelTraceId",
    span_id: "labelSpanId",
    parent_span_id: "labelParentSpanId",
    op: "labelOperationName",
    status: "labelStatus",
    exclusive_time: "labelExclusiveTime",
    client_sample_rate: "labelClientSampleRate",
    origin: "labelOrigin",
    data: "labelData",
  },
}

const BYTES_UNITS = ["B", "KiB", "MiB", "GiB", "TiB"] as const

const formatBytes = (bytes: number): string => {
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < BYTES_UNITS.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  const digits = unitIndex === 0 ? 0 : 1
  return `${value.toFixed(digits)} ${BYTES_UNITS[unitIndex]}`
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const formatGeo = (value: unknown): unknown => {
  if (!isRecord(value)) return value
  const record = value
  const parts = [record.city, record.subdivision, record.region].filter(
    (part): part is string => typeof part === "string" && part !== "",
  )
  if (parts.length === 0) return value
  const region = parts.pop()
  const country = typeof record.country_code === "string" ? ` (${record.country_code})` : ""
  return [...parts, region === undefined ? "" : `${region}${country}`].filter(Boolean).join(", ")
}

const formatContextValue = (type: string, key: string, value: unknown): unknown => {
  if (type === "user" && key === "geo") return formatGeo(value)
  if (
    (type === "app" || type === "device") &&
    typeof value === "number" &&
    ["memory_size", "free_memory", "usable_memory", "app_memory"].includes(key)
  ) {
    return formatBytes(value)
  }
  return value
}

const contextTitle = (card: ContextCardData, t: TFunction<"issues">): string =>
  Option.match(card.titleOverride, {
    onNone: () => {
      const translationKey =
        card.alias === "client_os"
          ? CONTEXT_TITLES.client_os
          : (CONTEXT_TITLES[card.type] ?? CONTEXT_TITLES[card.alias])
      return translationKey === undefined
        ? card.type === "default"
          ? card.alias
          : card.type
        : t(`detail.contexts.${translationKey}`)
    },
    onSome: (title) => title,
  })

const labelFor = (type: string, key: string, t: TFunction<"issues">): string => {
  const labelKey = CONTEXT_LABELS[type]?.[key]
  return labelKey === undefined ? key : t(`detail.contexts.${labelKey}`)
}

const contextTypeFor = (card: ContextCardData): string => {
  if (card.alias === "client_os") return "os"
  return card.type === "default" ? card.alias : card.type
}

function ContextIcon({ card }: { readonly card: ContextCardData }) {
  const type = contextTypeFor(card)
  if (type === "user") {
    const nameEntry = card.entries.find((entry) => entry.key === "username" || entry.key === "name")
    const emailEntry = card.entries.find((entry) => entry.key === "email")
    const rawName = nameEntry?.value ?? emailEntry?.value
    const initial = typeof rawName === "string" && rawName !== "" ? rawName.slice(0, 1) : "?"
    return (
      <span className="console-issue-detail-context-title-icon">
        <span className="console-issue-detail-context-avatar" aria-hidden="true">
          {initial}
        </span>
      </span>
    )
  }
  if (type === "browser") return <ContextSvg Icon={IconGlobe} />
  if (type === "runtime") return <ContextSvg Icon={IconTerminal} />
  if (type === "os") return <ContextSvg Icon={IconWindow} />
  if (type === "device") return <ContextSvg Icon={IconMobile} />
  if (type === "app") return <ContextSvg Icon={IconWindow} />
  return null
}

function ContextSvg({ Icon }: { readonly Icon: typeof IconGlobe }) {
  return (
    <span className="console-issue-detail-context-title-icon">
      <Icon aria-hidden="true" size="xs" />
    </span>
  )
}

function ContextValue({
  entry,
  type,
  projectId,
}: {
  readonly entry: ContextEntryView
  readonly type: string
  readonly projectId: string
}) {
  if (entry.kind === "email" && typeof entry.value === "string") {
    return (
      <a className="console-issue-detail-kv-link" href={`mailto:${entry.value}`}>
        {entry.value}
      </a>
    )
  }
  if (entry.kind === "trace" && typeof entry.value === "string") {
    if (isValidTraceId(entry.value)) {
      return (
        <Link
          to="/traces/$traceId"
          params={{ traceId: entry.value }}
          search={{ projectId }}
          className="console-issue-detail-kv-link"
        >
          {entry.value}
        </Link>
      )
    }
    return <KeyValueValue value={entry.value} />
  }
  return <KeyValueValue value={formatContextValue(type, entry.key, entry.value)} />
}

function ContextCardView({
  card,
  projectId,
}: {
  readonly card: ContextCardData
  readonly projectId: string
}) {
  const { t } = useTranslation("issues")
  const type = contextTypeFor(card)
  const entries = card.entries
    .map((entry) => ({ entry, label: labelFor(type, entry.key, t) }))
    .toSorted((left, right) => left.label.localeCompare(right.label))
  const title = (
    <div className="console-issue-detail-context-title">
      <span>{contextTitle(card, t)}</span>
      <ContextIcon card={card} />
    </div>
  )
  return (
    <KeyValueCard title={title}>
      {entries.map(({ entry, label }) => (
        <KeyValueRow key={entry.key} label={label}>
          <ContextValue entry={entry} type={type} projectId={projectId} />
        </KeyValueRow>
      ))}
    </KeyValueCard>
  )
}

export function EventContexts({
  event,
  projectId,
}: {
  readonly event: StoredEvent
  readonly projectId: string
}) {
  const { t } = useTranslation("issues")
  const cards = useMemo(() => contextCardsFrom(event), [event])
  const columns = splitIntoColumns(cards, 2, (card) => card.alias)
  if (cards.length === 0) return null
  return (
    <EventSection id="context" title={t("detail.event.context")} persistKey="contexts" deferred>
      <div className="console-issue-detail-contexts">
        {columns.map((column) => (
          <div key={column.id} className="console-issue-detail-contexts-column">
            {column.items.map((card) => (
              <ContextCardView key={card.alias} card={card} projectId={projectId} />
            ))}
          </div>
        ))}
      </div>
    </EventSection>
  )
}
