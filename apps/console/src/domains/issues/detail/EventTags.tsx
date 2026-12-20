import { IconEllipsis } from "@sentry/icons/ellipsis"
import type { StoredEvent } from "@watchpost/contract"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { tagsFrom } from "#/domains/issues/detail/event-view.ts"
import { EventSection } from "#/domains/issues/detail/EventSection.tsx"
import { KeyValueColumns, splitIntoColumns } from "#/domains/issues/detail/KeyValue.tsx"
import { ToggleGroup, ToggleGroupItem } from "@/index.ts"

type TagFilter = "all" | "custom" | "application" | "client" | "other"

const FILTER_KEYS: Readonly<Record<string, ReadonlySet<string>>> = {
  application: new Set([
    "app",
    "app.app_start_time",
    "app.device_app_hash",
    "app.build_type",
    "app.app_identifier",
    "app.app_name",
    "app.app_version",
    "app.app_build",
    "app.app_memory",
    "app.in_foreground",
    "runtime",
    "runtime.name",
    "runtime.context",
    "runtime.version",
    "runtime.build",
    "release",
    "dist",
    "environment",
    "platform",
    "app.identifier",
    "hostname",
    "server_name",
    "site",
  ]),
  client: new Set([
    "browser",
    "browser.name",
    "browser.version",
    "device",
    "device.family",
    "device.model",
    "device.model_id",
    "device.arch",
    "device.battery_level",
    "device.orientation",
    "device.manufacturer",
    "device.brand",
    "device.screen_resolution",
    "device.screen_width_pixels",
    "device.screen_height_pixels",
    "device.screen_density",
    "device.screen_dpi",
    "device.online",
    "device.charging",
    "device.low_memory",
    "device.simulator",
    "device.memory_size",
    "device.free_memory",
    "device.usable_memory",
    "client_os",
    "client_os.name",
    "client_os.version",
    "client_os.build",
    "client_os.kernel_version",
    "client_os.rooted",
    "client_os.raw_description",
    "os",
    "os.name",
    "os.version",
    "os.build",
    "os.kernel_version",
    "os.rooted",
    "os.raw_description",
    "user",
    "mobile",
    "device.class",
    "site",
    "url",
  ]),
  other: new Set([
    "monitor.slug",
    "monitor.incident",
    "monitor.id",
    "monitor.status",
    "handled",
    "level",
    "mechanism",
    "url",
    "sdk.name",
    "sdk.version",
    "hostname",
    "server_name",
    "site",
    "transaction.start",
    "transaction.end",
    "transaction",
    "transaction.method",
    "transaction.op",
    "action",
    "category",
    "description",
    "domain",
    "raw_domain",
    "group",
    "http.decoded_response_content_length",
    "http.response_content_length",
    "http.response_transfer_size",
    "resource.render_blocking_status",
    "op",
    "status_code",
    "system",
    "ttfd",
    "ttid",
    "file_extension",
    "main_thread",
    "app_start_type",
    "replay_id",
    "replayId",
    "transaction.status",
    "http.method",
    "http.status_code",
    "geo.country_code",
  ]),
}

const DEFAULT_TAGS: ReadonlySet<string> = new Set(
  Object.values(FILTER_KEYS).flatMap((keys) => Array.from(keys)),
)

type TagNode = {
  readonly label: string
  fullKey?: string
  value?: string
  readonly children: Map<string, TagNode>
}

type TagRow = {
  readonly id: string
  readonly label: string
  readonly fullKey: string | undefined
  readonly value: string | undefined
  readonly depth: number
  readonly hasStem: boolean
}

type TagGroup = {
  readonly id: string
  readonly rows: readonly TagRow[]
}

const addTag = (nodes: Map<string, TagNode>, key: string, fullKey: string, value: string) => {
  const dot = key.indexOf(".")
  if (dot <= 0 || key.includes("..")) {
    const existing = nodes.get(key)
    if (existing !== undefined) {
      existing.fullKey = fullKey
      existing.value = value
      return
    }
    nodes.set(key, { label: key, fullKey, value, children: new Map() })
    return
  }
  const head = key.slice(0, dot)
  const tail = key.slice(dot + 1)
  const existing = nodes.get(head)
  if (existing !== undefined) {
    addTag(existing.children, tail, fullKey, value)
    return
  }
  const node: TagNode = { label: head, children: new Map() }
  nodes.set(head, node)
  addTag(node.children, tail, fullKey, value)
}

const flattenNode = (
  path: string,
  node: TagNode,
  depth: number,
  hasStem: boolean,
): readonly TagRow[] => {
  const row: TagRow = {
    id: node.fullKey ?? path,
    label: node.label,
    fullKey: node.fullKey,
    value: node.value,
    depth,
    hasStem,
  }
  const children = [...node.children.entries()].flatMap(([name, child], index, entries) =>
    flattenNode(
      `${path}.${name}`,
      child,
      depth + 1,
      index < entries.length - 1 && child.children.size === 0,
    ),
  )
  return [row, ...children]
}

const tagGroupsFrom = (entries: readonly { readonly key: string; readonly value: string }[]) => {
  const tree = new Map<string, TagNode>()
  for (const entry of entries) addTag(tree, entry.key, entry.key, entry.value)
  return [...tree.entries()].map<TagGroup>(([name, node]) => ({
    id: name,
    rows: flattenNode(name, node, 0, false),
  }))
}

const filterTags = (
  entries: readonly { readonly key: string; readonly value: string }[],
  filter: TagFilter,
) => {
  if (filter === "all") return entries
  if (filter === "custom") return entries.filter((entry) => !DEFAULT_TAGS.has(entry.key))
  const keys = FILTER_KEYS[filter]
  return entries.filter((entry) => keys?.has(entry.key) === true)
}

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
      className="console-issue-detail-kv-row console-issue-detail-tag-row"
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
  const tags = useMemo(() => tagsFrom(event.raw), [event.raw])
  const [filter, setFilter] = useState<TagFilter>("all")
  const available = (["application", "client", "other"] as const).filter((candidate) =>
    tags.some((tag) => FILTER_KEYS[candidate]?.has(tag.key) === true),
  )
  const filters: readonly TagFilter[] = ["all", "custom", ...available]
  const filtered = filterTags(tags, filter)
  const groups = useMemo(() => tagGroupsFrom(filtered), [filtered])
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
                {t(`detail.event.tagFilter.${candidate}`)}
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
