import type { StoredEvent } from "@watchpost/contract"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { extraEntriesFrom } from "#/domains/issues/detail/event-view.ts"
import { EventSection } from "#/domains/issues/detail/EventSection.tsx"
import { KeyValueCard, KeyValueRow } from "#/domains/issues/detail/KeyValue.tsx"
import { StructuredValue } from "#/domains/issues/detail/StructuredData.tsx"
import { ToggleGroup, ToggleGroupItem } from "@/index.ts"

type ExtraView = "formatted" | "raw"

const rawText = (value: unknown): string => {
  if (typeof value === "string") return value
  if (value === null || value === undefined) return String(value)
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return value.toString()
  }
  try {
    return JSON.stringify(value)
  } catch {
    return ""
  }
}

export function EventExtra({ event }: { readonly event: StoredEvent }) {
  const { t } = useTranslation("issues")
  const [view, setView] = useState<ExtraView>("formatted")
  const entries = useMemo(
    () => extraEntriesFrom(event.raw).toSorted((left, right) => left.key.localeCompare(right.key)),
    [event.raw],
  )
  if (entries.length === 0) return null
  return (
    <EventSection
      id="additional-data"
      title={t("detail.event.additionalData")}
      persistKey="extra"
      deferred
      actions={
        <div className="console-issue-detail-segmented">
          <ToggleGroup
            value={[view]}
            spacing={0}
            onValueChange={([next]) => {
              if (next === "formatted" || next === "raw") setView(next)
            }}
          >
            <ToggleGroupItem value="formatted">{t("detail.event.formatted")}</ToggleGroupItem>
            <ToggleGroupItem value="raw">{t("detail.event.raw")}</ToggleGroupItem>
          </ToggleGroup>
        </div>
      }
    >
      <KeyValueCard>
        {entries.map((entry) => (
          <KeyValueRow key={entry.key} label={entry.key}>
            {view === "raw" ? (
              <span className="console-issue-detail-kv-text">{rawText(entry.value)}</span>
            ) : (
              <StructuredValue
                value={entry.value}
                maxDepth={2}
                autoCollapseLimit={5}
                quotedStrings={false}
                base
              />
            )}
          </KeyValueRow>
        ))}
      </KeyValueCard>
    </EventSection>
  )
}
