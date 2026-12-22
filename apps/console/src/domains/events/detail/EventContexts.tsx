import { IconGlobe } from "@sentry/icons/globe"
import { IconMobile } from "@sentry/icons/mobile"
import { IconTerminal } from "@sentry/icons/terminal"
import { IconWindow } from "@sentry/icons/window"
import { Link } from "@tanstack/react-router"
import type { StoredEvent } from "@watchpost/contract"
import { Predicate } from "effect"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { formatBytes } from "#/shared/lib/format.ts"

import {
  contextCardsFrom,
  type ContextCardView as ContextCardData,
  type ContextEntryView,
} from "./context-cards.ts"
import { contextFieldLabel, contextTitle } from "./context-labels.ts"
import { EventSection } from "./EventSection.tsx"
import { KeyValueCard, KeyValueRow, KeyValueValue, splitIntoColumns } from "./KeyValue.tsx"
import { isValidTraceId } from "./raw-fields.ts"

const formatGeo = (value: unknown): unknown => {
  if (!Predicate.isObject(value)) return value
  const parts = [value.city, value.subdivision, value.region].filter(
    (part): part is string => typeof part === "string" && part !== "",
  )
  if (parts.length === 0) return value
  const region = parts.pop()
  const country = typeof value.country_code === "string" ? ` (${value.country_code})` : ""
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
    .map((entry) => ({ entry, label: contextFieldLabel(type, entry.key, t) }))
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
