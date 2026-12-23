import { IconEllipsis } from "@sentry/icons/ellipsis"
import type { StoredEvent } from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group.tsx"

import { tagsFrom } from "./event-view.ts"
import { EventSection } from "./EventSection.tsx"
import { KeyValueColumns, splitIntoColumns } from "./KeyValue.tsx"
import {
  FILTER_KEYS,
  filterTags,
  tagFilterLabel,
  tagGroupsFrom,
  type TagFilter,
  type TagRow,
} from "./tag-tree.ts"

function TagRowView({
  row,
  onSelect,
}: {
  readonly row: TagRow
  readonly onSelect: (key: string) => void
}) {
  const keyCell = (
    <div className="console-issue-detail-tag-key" data-depth={row.depth}>
      {row.depth > 0 && (
        <>
          <span
            className="console-issue-detail-tag-spacer"
            data-depth={row.depth}
            data-has-stem={row.hasStem || undefined}
          />
          <span className="console-issue-detail-tag-branch" />
        </>
      )}
      <span className="console-issue-detail-kv-key">{row.label}</span>
    </div>
  )
  const valueCell = (
    <div className="console-issue-detail-tag-value">
      <span className="console-issue-detail-kv-value">{row.value ?? ""}</span>
      {row.fullKey !== undefined && (
        <span className="console-issue-detail-tag-action" aria-hidden="true">
          <IconEllipsis size="xs" />
        </span>
      )}
    </div>
  )
  if (row.fullKey === undefined) {
    return (
      <div className="console-issue-detail-kv-row">
        {keyCell}
        {valueCell}
      </div>
    )
  }
  return (
    <button
      type="button"
      className="console-issue-detail-kv-row console-issue-detail-event-tag-row cursor-pointer border-0 text-start font-sans text-xs leading-snug"
      onClick={() => {
        onSelect(row.fullKey ?? "")
      }}
    >
      {keyCell}
      {valueCell}
    </button>
  )
}

export function EventTags({
  event,
  onShowTag,
}: {
  readonly event: StoredEvent
  readonly onShowTag: (key: string) => void
}) {
  const { t } = useTranslation("issues")
  const tags = tagsFrom(event.raw)
  const [filter, setFilter] = useState<TagFilter>("all")
  const available = (["application", "client", "other"] as const).filter((candidate) =>
    tags.some((tag) => FILTER_KEYS[candidate].has(tag.key)),
  )
  const filters: readonly TagFilter[] = ["all", "custom", ...available]
  const filtered = filterTags(tags, filter)
  const groups = tagGroupsFrom(filtered)
  const columns = splitIntoColumns(
    groups,
    2,
    (group) => group.id,
    (group) => group.rows.length,
  ).map((column) => ({
    id: column.id,
    rows: column.items.flatMap((group) =>
      group.rows.map((row) => <TagRowView key={row.id} row={row} onSelect={onShowTag} />),
    ),
  }))

  return (
    <EventSection
      id="tags"
      title={t("detail.event.tags")}
      persistKey="tags"
      deferred
      actions={
        <div className="console-issue-detail-segmented">
          <ToggleGroup
            value={[filter]}
            spacing={0}
            onValueChange={([next]) => {
              if (next === "all" || next === "custom") {
                setFilter(next)
                return
              }
              if (next === "application" || next === "client" || next === "other") {
                setFilter(next)
              }
            }}
          >
            {filters.map((candidate) => (
              <ToggleGroupItem key={candidate} value={candidate}>
                {tagFilterLabel(t, candidate)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      }
    >
      <KeyValueColumns columns={columns} />
    </EventSection>
  )
}
