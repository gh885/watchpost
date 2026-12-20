import { IconCopy } from "@sentry/icons/copy"
import { IconOpen } from "@sentry/icons/open"
import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"
import { useMemo, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { EventCopyAsDropdown } from "#/domains/issues/detail/CopyAsMenu.tsx"
import { requestFrom, type RequestView } from "#/domains/issues/detail/event-view.ts"
import { EventSection } from "#/domains/issues/detail/EventSection.tsx"
import { useHighlightedLines } from "#/domains/issues/detail/HighlightedCode.tsx"
import { KeyValueCard, KeyValueRow, KeyValueValue } from "#/domains/issues/detail/KeyValue.tsx"
import { StructuredValue } from "#/domains/issues/detail/StructuredData.tsx"
import { copyWithToast } from "#/shared/lib/clipboard.ts"
import { Button, DropdownMenuItem, ToggleGroup, ToggleGroupItem } from "@/index.ts"

type RequestMode = "formatted" | "curl"

type RequestRow = {
  readonly id: string
  readonly label: string
  readonly value: unknown
}

type UrlInfo = {
  readonly fullUrl: string
  readonly path: string
  readonly hostname: string
  readonly parsed: boolean
}

const rowsFromEntries = (
  entries: readonly (readonly [string, unknown])[],
): readonly RequestRow[] => {
  const counts = new Map<string, number>()
  return entries.map(([label, value]) => {
    const count = counts.get(label) ?? 0
    counts.set(label, count + 1)
    return { id: `${label}-${count}`, label, value }
  })
}

const isPairList = (value: unknown): value is readonly (readonly [unknown, unknown])[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((item) => Array.isArray(item) && item.length >= 2)

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const pairsFromUnknown = (value: unknown): readonly (readonly [string, unknown])[] => {
  if (isPairList(value)) {
    return value.map(([key, entry]) => [String(key), entry] as const)
  }
  if (!isRecord(value)) return []
  return Object.entries(value)
}

const rowsFromUnknown = (value: unknown): readonly RequestRow[] => {
  if (value === undefined || value === null) return []
  const pairs = pairsFromUnknown(value)
  if (pairs.length > 0) return rowsFromEntries(pairs)
  if (typeof value === "string") return [{ id: "data", label: "data", value }]
  return [{ id: "data", label: "data", value }]
}

const queryPairsFromString = (value: string): readonly (readonly [string, unknown])[] => {
  const params = new URLSearchParams(value.startsWith("?") ? value.slice(1) : value)
  return [...params.entries()].map(([key, entry]) => [key, entry] as const)
}

const cookiePairsFromString = (value: string): readonly (readonly [string, unknown])[] =>
  value
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((part) => {
      const separator = part.indexOf("=")
      if (separator < 0) return [part, ""] as const
      return [part.slice(0, separator).trim(), part.slice(separator + 1).trim()] as const
    })

const queryRows = (view: RequestView, parsedUrl: URL | null): readonly RequestRow[] =>
  Option.match(view.query, {
    onNone: () => {
      if (parsedUrl === null || parsedUrl.search === "") return []
      return rowsFromEntries(queryPairsFromString(parsedUrl.search))
    },
    onSome: (value) => {
      if (typeof value === "string") return rowsFromEntries(queryPairsFromString(value))
      return rowsFromUnknown(value)
    },
  })

const fragmentRows = (view: RequestView, parsedUrl: URL | null): readonly RequestRow[] => {
  const value = Option.match(view.fragment, {
    onNone: () => {
      if (parsedUrl === null || parsedUrl.hash === "") return Option.none()
      return Option.some(parsedUrl.hash.slice(1))
    },
    onSome: (fragment) => Option.some(fragment),
  })
  return Option.match(value, {
    onNone: () => [],
    onSome: (fragment) => {
      if (typeof fragment === "string") {
        return fragment === "" ? [] : [{ id: "data", label: "data", value: fragment }]
      }
      return rowsFromUnknown(fragment)
    },
  })
}

const cookieRows = (view: RequestView): readonly RequestRow[] =>
  Option.match(view.cookies, {
    onNone: () => [],
    onSome: (value) => {
      if (typeof value === "string") return rowsFromEntries(cookiePairsFromString(value))
      return rowsFromUnknown(value)
    },
  })

const headerPairs = (view: RequestView): readonly (readonly [string, string])[] =>
  Option.match(view.headers, {
    onNone: () => [],
    onSome: (value) =>
      pairsFromUnknown(value).map(
        ([key, entry]) => [key, typeof entry === "string" ? entry : String(entry)] as const,
      ),
  })

const headerRows = (view: RequestView): readonly RequestRow[] =>
  Option.match(view.headers, {
    onNone: () => [],
    onSome: (value) => rowsFromUnknown(value),
  })

const envRows = (view: RequestView): readonly RequestRow[] =>
  Option.match(view.env, {
    onNone: () => [],
    onSome: (value) => rowsFromUnknown(value),
  })

const isValidHttpUrl = (value: string): boolean => {
  try {
    const parsed = new URL(value)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}

const urlText = (view: RequestView): string | undefined => {
  const raw = Option.getOrElse(view.url, () => "")
  if (raw === "") return undefined
  const query = Option.match(view.query, {
    onNone: () => undefined,
    onSome: (value) => {
      if (typeof value === "string") return value
      const pairs = pairsFromUnknown(value)
      return pairs.length === 0
        ? undefined
        : pairs
            .map(
              ([key, entry]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(entry))}`,
            )
            .join("&")
    },
  })
  const fragment = Option.match(view.fragment, {
    onNone: () => undefined,
    onSome: (value) => (typeof value === "string" ? value : undefined),
  })
  let full = raw
  if (query !== undefined && query !== "" && !full.includes("?")) full += `?${query}`
  if (fragment !== undefined && fragment !== "" && !full.includes("#")) full += `#${fragment}`
  return full
}

const urlInfo = (view: RequestView): UrlInfo => {
  const fullUrl = urlText(view) ?? ""
  if (fullUrl === "" || !isValidHttpUrl(fullUrl)) {
    return { fullUrl, path: "", hostname: "", parsed: false }
  }
  try {
    const parsed = new URL(fullUrl)
    return { fullUrl: parsed.href, path: parsed.pathname, hostname: parsed.hostname, parsed: true }
  } catch {
    return { fullUrl, path: "", hostname: "", parsed: false }
  }
}

const contentTypeOf = (view: RequestView): string | undefined => {
  const explicit = Option.getOrUndefined(view.inferredContentType)
  if (explicit !== undefined) return explicit
  const header = headerPairs(view).find(([key]) => key.toLowerCase() === "content-type")
  if (header === undefined) return undefined
  const value = header[1].toLowerCase()
  if (value.includes("application/json")) return "application/json"
  if (value.includes("application/x-www-form-urlencoded")) {
    return "application/x-www-form-urlencoded"
  }
  if (value.includes("multipart/form-data")) return "multipart/form-data"
  return undefined
}

const escapeBashString = (value: string): string => value.replace(/(["$`\\])/gu, "\\$1")

const sortJsonValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sortJsonValue)
  if (!isRecord(value)) return value
  const sorted: Record<string, unknown> = {}
  for (const key of Object.keys(value).toSorted((left, right) =>
    left.localeCompare(right, undefined, { sensitivity: "base", numeric: true }),
  )) {
    sorted[key] = sortJsonValue(value[key])
  }
  return sorted
}

const formBody = (data: unknown): string => {
  const params = new URLSearchParams()
  for (const [key, value] of pairsFromUnknown(data)) {
    params.append(key, typeof value === "string" ? value : String(value))
  }
  return params.toString()
}

const buildCurl = (view: RequestView, info: UrlInfo, contentType: string | undefined): string => {
  const method = Option.getOrUndefined(view.method)
  let result = "curl"
  if (method !== undefined && method !== "GET") result += ` \\\n -X ${method}`
  const headers = headerPairs(view).toSorted(([left], [right]) =>
    left === right ? 0 : left < right ? -1 : 1,
  )
  const compressed = headers.some(
    ([key, value]) => key === "Accept-Encoding" && value.includes("gzip"),
  )
  if (compressed) result += " \\\n --compressed"
  for (const [key, value] of headers) {
    result += ` \\\n -H "${escapeBashString(`${key}: ${value}`)}"`
  }
  const data = Option.getOrUndefined(view.data)
  if (data !== undefined) {
    if (contentType === "application/json") {
      result += ` \\\n --data "${escapeBashString(JSON.stringify(sortJsonValue(data)))}"`
    } else if (
      contentType === "application/x-www-form-urlencoded" ||
      contentType === "multipart/form-data"
    ) {
      result += ` \\\n --data "${escapeBashString(formBody(data))}"`
    } else if (typeof data === "string") {
      result += ` \\\n --data "${escapeBashString(data)}"`
    }
  }
  result += ` \\\n "${escapeBashString(info.fullUrl)}"`
  return result
}

const truncatePath = (path: string): string => (path.length > 36 ? `…${path.slice(-35)}` : path)

function CurlCode({ code }: { readonly code: string }) {
  const { lines: highlighted, keys } = useHighlightedLines(code, "bash")
  return (
    <pre className="console-issue-detail-request-curl">
      {highlighted.map((line, index) => (
        <span key={keys[index] ?? ""}>
          {line}
          {index < highlighted.length - 1 ? "\n" : ""}
        </span>
      ))}
    </pre>
  )
}

function RequestDataCard({
  title,
  rows,
}: {
  readonly title: string
  readonly rows: readonly RequestRow[]
}) {
  const { t } = useTranslation("issues")
  const [expanded, setExpanded] = useState(false)
  if (rows.length === 0) return null
  const visible = expanded ? rows : rows.slice(0, 5)
  return (
    <KeyValueCard title={title}>
      {visible.map((row) => (
        <KeyValueRow key={row.id} label={row.label}>
          <KeyValueValue value={row.value} />
        </KeyValueRow>
      ))}
      {rows.length > 5 && (
        <button
          type="button"
          className="console-issue-detail-request-more"
          onClick={() => {
            setExpanded((current) => !current)
          }}
        >
          {expanded ? t("detail.event.showLess") : t("detail.event.showMore")}
        </button>
      )}
    </KeyValueCard>
  )
}

function RequestCopyMenu({ info }: { readonly info: UrlInfo }) {
  const { t } = useTranslation("issues")
  const copy = (text: string) => {
    void copyWithToast(text, t("feed.copied"), t("feed.copyError"))
  }
  return (
    <EventCopyAsDropdown menu>
      <DropdownMenuItem
        disabled={info.fullUrl === ""}
        onClick={() => {
          if (info.fullUrl !== "") copy(info.fullUrl)
        }}
      >
        {t("detail.request.fullUrl")}
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={info.path === ""}
        onClick={() => {
          if (info.path !== "") copy(info.path)
        }}
      >
        {t("detail.request.path")}
      </DropdownMenuItem>
    </EventCopyAsDropdown>
  )
}

function BodyCard({
  data,
  contentType,
}: {
  readonly data: unknown
  readonly contentType: string | undefined
}) {
  const { t } = useTranslation("issues")
  const isForm =
    contentType === "application/x-www-form-urlencoded" || contentType === "multipart/form-data"
  const isJson =
    contentType === "application/json" ||
    (contentType === undefined && typeof data === "object" && data !== null)
  if (isForm) {
    return <RequestDataCard title={t("detail.request.body")} rows={rowsFromUnknown(data)} />
  }
  if (isJson) {
    return (
      <KeyValueCard title={t("detail.request.body")}>
        <div className="console-issue-detail-request-body">
          <StructuredValue
            value={data}
            maxDepth={2}
            autoCollapseLimit={5}
            quotedKeys
            quotedStrings
            base
          />
          <span className="console-issue-detail-request-body-copy">
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("detail.event.copyToClipboard")}
              onClick={() => {
                void copyWithToast(
                  JSON.stringify(data, null, 2),
                  t("feed.copied"),
                  t("feed.copyError"),
                )
              }}
            >
              <IconCopy aria-hidden="true" size="xs" />
            </Button>
          </span>
        </div>
      </KeyValueCard>
    )
  }
  const text = typeof data === "string" ? data : JSON.stringify(data, null, 2)
  return (
    <KeyValueCard title={t("detail.request.body")}>
      <div className="console-issue-detail-request-body">
        <pre className="console-issue-detail-request-body-text">{text}</pre>
        <span className="console-issue-detail-request-body-copy">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("detail.event.copyToClipboard")}
            onClick={() => {
              void copyWithToast(text, t("feed.copied"), t("feed.copyError"))
            }}
          >
            <IconCopy aria-hidden="true" size="xs" />
          </Button>
        </span>
      </div>
    </KeyValueCard>
  )
}

function RequestHeader({ method, info }: { readonly method: string; readonly info: UrlInfo }) {
  return (
    <div className="console-issue-detail-request-title">
      <span className="console-issue-detail-request-method">{method}</span>
      {info.parsed ? (
        <a
          className="console-issue-detail-request-url"
          href={info.fullUrl}
          target="_blank"
          rel="noreferrer"
          title={info.fullUrl}
        >
          <span>{truncatePath(info.path)}</span>
          <IconOpen aria-hidden="true" size="xs" className="console-issue-detail-request-open" />
        </a>
      ) : info.fullUrl !== "" ? (
        <span className="console-issue-detail-request-url">{info.fullUrl}</span>
      ) : null}
      {info.parsed && <span className="console-issue-detail-request-host">{info.hostname}</span>}
    </div>
  )
}

function RequestSection({ view }: { readonly view: RequestView }) {
  const { t } = useTranslation("issues")
  const [mode, setMode] = useState<RequestMode>("formatted")
  const method = Option.getOrElse(view.method, () => "GET")
  const info = urlInfo(view)
  const contentType = contentTypeOf(view)
  const hasUrl = Option.isSome(view.method) && Option.isSome(view.url)
  const canCurl = hasUrl && info.parsed
  const canCopy = info.parsed || info.path !== ""
  const actions: ReactNode[] = []
  if (canCurl) {
    actions.push(
      <div key="mode" className="console-issue-detail-segmented">
        <ToggleGroup
          value={[mode]}
          spacing={0}
          onValueChange={([next]) => {
            if (next === "formatted" || next === "curl") setMode(next)
          }}
        >
          <ToggleGroupItem value="formatted">{t("detail.event.formatted")}</ToggleGroupItem>
          <ToggleGroupItem value="curl">
            <span className="font-mono">{t("detail.request.curl")}</span>
          </ToggleGroupItem>
        </ToggleGroup>
      </div>,
    )
  }
  if (canCopy) actions.push(<RequestCopyMenu key="copy" info={info} />)
  const parsedUrl = info.parsed ? new URL(info.fullUrl) : null
  return (
    <EventSection
      id="request"
      title={t("detail.event.request")}
      persistKey="request"
      deferred
      actions={actions}
    >
      <RequestHeader method={method} info={info} />
      {mode === "curl" && canCurl ? (
        <CurlCode code={buildCurl(view, info, contentType)} />
      ) : (
        <>
          {Option.match(view.data, {
            onNone: () => null,
            onSome: (data) => <BodyCard data={data} contentType={contentType} />,
          })}
          <RequestDataCard
            title={t("detail.request.queryString")}
            rows={queryRows(view, parsedUrl)}
          />
          <RequestDataCard
            title={t("detail.request.fragment")}
            rows={fragmentRows(view, parsedUrl)}
          />
          <RequestDataCard title={t("detail.request.cookies")} rows={cookieRows(view)} />
          <RequestDataCard title={t("detail.request.headers")} rows={headerRows(view)} />
          <RequestDataCard title={t("detail.request.environment")} rows={envRows(view)} />
        </>
      )}
    </EventSection>
  )
}

export function EventRequest({ event }: { readonly event: StoredEvent }) {
  const request = useMemo(() => requestFrom(event.raw), [event.raw])
  return Option.match(request, {
    onNone: () => null,
    onSome: (view) => <RequestSection view={view} />,
  })
}
