import { IconChevron } from "@sentry/icons/chevron"
import { useState } from "react"
import { useTranslation } from "react-i18next"

type StructuredEntry = {
  readonly key: string | null
  readonly value: unknown
}

const isPlainContainer = (
  value: unknown,
): value is Readonly<Record<string, unknown>> | readonly unknown[] =>
  typeof value === "object" && value !== null

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  isPlainContainer(value) && !Array.isArray(value)

const structuredEntries = (value: unknown): readonly StructuredEntry[] => {
  if (Array.isArray(value)) {
    const items: readonly unknown[] = value
    return items.map((entry) => ({ key: null, value: entry }))
  }
  if (!isRecord(value)) return []
  return Object.keys(value)
    .toSorted((left, right) =>
      left.localeCompare(right, undefined, { sensitivity: "base", numeric: true }),
    )
    .map((key) => ({ key, value: value[key] }))
}

const structuredEntryKey = (entry: StructuredEntry, index: number): string =>
  `${index}-${entry.key ?? ""}-${typeof entry.value === "string" ? entry.value : typeof entry.value}`

const formatScalar = (value: unknown): string => {
  if (value === null || value === undefined) return ""
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return value.toString()
  }
  return ""
}

export type StructuredProps = {
  readonly depth?: number
  readonly maxDepth: number
  readonly base?: boolean
  readonly quotedKeys?: boolean
  readonly quotedStrings?: boolean
  readonly autoCollapseLimit?: number
}

function ScalarValue({
  value,
  quotedStrings,
}: {
  readonly value: unknown
  readonly quotedStrings: boolean
}) {
  if (value === null) {
    return (
      <span className="console-issue-detail-breadcrumbs-json-property">
        {JSON.stringify(value)}
      </span>
    )
  }
  if (typeof value === "boolean") {
    return (
      <span className="console-issue-detail-breadcrumbs-json-property">
        {value ? "true" : "false"}
      </span>
    )
  }
  if (typeof value === "number") {
    return (
      <span className="console-issue-detail-breadcrumbs-json-property">
        {Number.isFinite(value) ? String(value) : "null"}
      </span>
    )
  }
  if (typeof value === "string") {
    return quotedStrings ? (
      <span className="console-issue-detail-breadcrumbs-json-string">{`"${value}"`}</span>
    ) : (
      <span className="console-issue-detail-breadcrumbs-json-plain">{value}</span>
    )
  }
  return (
    <span className="console-issue-detail-breadcrumbs-json-property">{formatScalar(value)}</span>
  )
}

function ContainerValue({
  value,
  depth = 0,
  maxDepth,
  base = false,
  quotedKeys = false,
  quotedStrings = true,
  autoCollapseLimit = Number.POSITIVE_INFINITY,
}: StructuredProps & {
  readonly value: Readonly<Record<string, unknown>> | readonly unknown[]
}) {
  const { t } = useTranslation("issues")
  const entries = structuredEntries(value)
  const [expanded, setExpanded] = useState(depth < maxDepth && entries.length <= autoCollapseLimit)
  const isArray = Array.isArray(value)
  const open = isArray ? "[" : "{"
  const close = isArray ? "]" : "}"
  if (entries.length === 0) {
    return (
      <span className="console-issue-detail-breadcrumbs-json-punct">
        {open}
        {close}
      </span>
    )
  }
  return (
    <span className="console-issue-detail-breadcrumbs-json-container" data-base={base || undefined}>
      <button
        type="button"
        className="console-issue-detail-breadcrumbs-json-toggle"
        aria-label={expanded ? t("detail.breadcrumbs.collapse") : t("detail.breadcrumbs.expand")}
        onClick={() => {
          setExpanded((openState) => !openState)
        }}
      >
        <IconChevron direction={expanded ? "down" : "right"} aria-hidden="true" />
      </button>
      <span className="console-issue-detail-breadcrumbs-json-punct">{open}</span>
      {expanded ? (
        <div className="console-issue-detail-breadcrumbs-json-children">
          {entries.map((entry, index) => (
            <div key={structuredEntryKey(entry, index)}>
              {entry.key !== null && (
                <>
                  <span className="console-issue-detail-breadcrumbs-json-key">
                    {quotedKeys ? `"${entry.key}"` : entry.key}
                  </span>
                  <span className="console-issue-detail-breadcrumbs-json-punct">: </span>
                </>
              )}
              <StructuredValue
                value={entry.value}
                depth={depth + 1}
                maxDepth={maxDepth}
                quotedKeys={quotedKeys}
                quotedStrings={quotedStrings}
                autoCollapseLimit={autoCollapseLimit}
              />
              {index < entries.length - 1 && (
                <span className="console-issue-detail-breadcrumbs-json-punct">,</span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <button
          type="button"
          className="console-issue-detail-breadcrumbs-json-count"
          onClick={() => {
            setExpanded(true)
          }}
        >
          {t("detail.breadcrumbs.itemsCount", { count: entries.length })}
        </button>
      )}
      <span className="console-issue-detail-breadcrumbs-json-punct">{close}</span>
    </span>
  )
}

export function StructuredValue({
  value,
  depth = 0,
  maxDepth,
  base = false,
  quotedKeys = false,
  quotedStrings = true,
  autoCollapseLimit = Number.POSITIVE_INFINITY,
}: StructuredProps & { readonly value: unknown }) {
  if (!isPlainContainer(value)) {
    return <ScalarValue value={value} quotedStrings={quotedStrings} />
  }
  return (
    <ContainerValue
      value={value}
      depth={depth}
      maxDepth={maxDepth}
      base={base}
      quotedKeys={quotedKeys}
      quotedStrings={quotedStrings}
      autoCollapseLimit={autoCollapseLimit}
    />
  )
}
