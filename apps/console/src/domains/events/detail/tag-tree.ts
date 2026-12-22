import type { TFunction } from "i18next"

export type TagFilter = "all" | "custom" | "application" | "client" | "other"

export const FILTER_KEYS: Readonly<
  Record<"application" | "client" | "other", ReadonlySet<string>>
> = {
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

export type TagRow = {
  readonly id: string
  readonly label: string
  readonly fullKey: string | undefined
  readonly value: string | undefined
  readonly depth: number
  readonly hasStem: boolean
}

export type TagGroup = {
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

export const tagGroupsFrom = (
  entries: readonly { readonly key: string; readonly value: string }[],
): readonly TagGroup[] => {
  const tree = new Map<string, TagNode>()
  for (const entry of entries) addTag(tree, entry.key, entry.key, entry.value)
  return [...tree.entries()].map<TagGroup>(([name, node]) => ({
    id: name,
    rows: flattenNode(name, node, 0, false),
  }))
}

export const filterTags = (
  entries: readonly { readonly key: string; readonly value: string }[],
  filter: TagFilter,
): readonly { readonly key: string; readonly value: string }[] => {
  if (filter === "all") return entries
  if (filter === "custom") return entries.filter((entry) => !DEFAULT_TAGS.has(entry.key))
  const keys = FILTER_KEYS[filter]
  return entries.filter((entry) => keys.has(entry.key))
}

export const tagFilterLabel = (t: TFunction<"issues">, filter: TagFilter): string => {
  switch (filter) {
    case "all":
      return t("detail.event.tagFilter.all")
    case "custom":
      return t("detail.event.tagFilter.custom")
    case "application":
      return t("detail.event.tagFilter.application")
    case "client":
      return t("detail.event.tagFilter.client")
    case "other":
      return t("detail.event.tagFilter.other")
    default:
      return filter satisfies never
  }
}
