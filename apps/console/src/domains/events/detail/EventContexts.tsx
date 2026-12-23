import { IconGlobe } from "@sentry/icons/globe"
import { IconMobile } from "@sentry/icons/mobile"
import { IconTerminal } from "@sentry/icons/terminal"
import { IconWindow } from "@sentry/icons/window"
import { Link } from "@tanstack/react-router"
import type { ProjectId, StoredEvent } from "@watchpost/contract"
import { Predicate } from "effect"
import { useTranslation } from "react-i18next"

import { parseTraceId } from "#/shared/api/ids.ts"
import { formatBytes } from "#/shared/format.ts"

import {
  contextCardsFrom,
  type ContextCardView as ContextCardData,
  type ContextEntryView,
} from "./context-cards.ts"
import { contextFieldLabel, contextTitle } from "./context-labels.ts"
import { EventSection } from "./EventSection.tsx"
import { KeyValueCard, KeyValueRow, KeyValueValue, splitIntoColumns } from "./KeyValue.tsx"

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
      <span className="flex h-3.5 min-w-3.5 shrink-0 items-center justify-center text-foreground">
        <span
          className="flex size-3.5 items-center justify-center rounded-full bg-warning-vibrant font-sans text-micro leading-none font-bold text-on-vibrant uppercase"
          aria-hidden="true"
        >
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
    <span className="flex h-3.5 min-w-3.5 shrink-0 items-center justify-center text-foreground">
      <Icon aria-hidden="true" className="size-3.5" />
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
  readonly projectId: ProjectId
}) {
  if (entry.kind === "email" && typeof entry.value === "string") {
    return (
      <a
        className="cursor-pointer text-link underline decoration-dotted"
        href={`mailto:${entry.value}`}
      >
        {entry.value}
      </a>
    )
  }
  if (entry.kind === "trace" && typeof entry.value === "string") {
    const traceId = parseTraceId(entry.value)
    if (traceId !== false) {
      return (
        <Link
          to="/traces/$traceId"
          params={{ traceId }}
          search={{ projectId }}
          className="cursor-pointer text-link underline decoration-dotted"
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
  readonly projectId: ProjectId
}) {
  const { t } = useTranslation("issues")
  const type = contextTypeFor(card)
  const entries = card.entries
    .map((entry) => ({ entry, label: contextFieldLabel(type, entry.key, t) }))
    .toSorted((left, right) => left.label.localeCompare(right.label))
  const title = (
    <div className="flex w-full min-w-0 items-center justify-between gap-2">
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
  readonly projectId: ProjectId
}) {
  const { t } = useTranslation("issues")
  const cards = contextCardsFrom(event)
  const columns = splitIntoColumns(cards, 2, (card) => card.alias)
  if (cards.length === 0) return null
  return (
    <EventSection id="context" title={t("detail.event.context")} persistKey="contexts" deferred>
      <div className="grid grid-cols-2 items-start gap-x-3">
        {columns.map((column) => (
          <div key={column.id} className="flex min-w-0 flex-col">
            {column.items.map((card) => (
              <ContextCardView key={card.alias} card={card} projectId={projectId} />
            ))}
          </div>
        ))}
      </div>
    </EventSection>
  )
}
