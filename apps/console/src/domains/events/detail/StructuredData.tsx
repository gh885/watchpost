import { IconChevron } from "@sentry/icons/chevron"
import { cn } from "cn"
import { Predicate } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { formatUnknownValue } from "./raw-fields.ts"

type StructuredEntry = {
  readonly key: string | null
  readonly value: unknown
}

const structuredEntries = (value: unknown): readonly StructuredEntry[] => {
  if (Array.isArray(value)) {
    const items: readonly unknown[] = value
    return items.map((entry) => ({ key: null, value: entry }))
  }
  if (!Predicate.isObject(value)) return []
  return Object.keys(value)
    .toSorted((left, right) =>
      left.localeCompare(right, undefined, { sensitivity: "base", numeric: true }),
    )
    .map((key) => ({ key, value: value[key] }))
}

const structuredEntryKey = (entry: StructuredEntry, index: number): string =>
  `${index}-${entry.key ?? ""}-${typeof entry.value === "string" ? entry.value : typeof entry.value}`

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
    return <span className="text-accent-foreground">{JSON.stringify(value)}</span>
  }
  if (typeof value === "boolean") {
    return <span className="text-accent-foreground">{value ? "true" : "false"}</span>
  }
  if (typeof value === "number") {
    return (
      <span className="text-accent-foreground">
        {Number.isFinite(value) ? String(value) : "null"}
      </span>
    )
  }
  if (typeof value === "string") {
    return quotedStrings ? (
      <span className="text-success">{`"${value}"`}</span>
    ) : (
      <span className="text-foreground">{value}</span>
    )
  }
  return (
    <span className="text-accent-foreground">
      {formatUnknownValue(value, { nullText: "", stringifyObjects: false })}
    </span>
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
      <span className="text-muted-foreground">
        {open}
        {close}
      </span>
    )
  }
  return (
    <span className={cn("relative", base && "block", base && "pl-6")}>
      <button
        type="button"
        className={cn(
          "absolute top-0 flex h-4.5 w-6 cursor-pointer items-center justify-center rounded-xs border-0 bg-transparent p-0 text-foreground",
          base ? "left-0" : "-left-6",
        )}
        aria-label={expanded ? t("detail.breadcrumbs.collapse") : t("detail.breadcrumbs.expand")}
        onClick={() => {
          setExpanded((openState) => !openState)
        }}
      >
        <IconChevron
          direction={expanded ? "down" : "right"}
          aria-hidden="true"
          className="size-2.5"
        />
      </button>
      <span className="text-muted-foreground">{open}</span>
      {expanded ? (
        <div className="pl-3">
          {entries.map((entry, index) => (
            <div key={structuredEntryKey(entry, index)}>
              {entry.key !== null && (
                <>
                  <span className="text-destructive">
                    {quotedKeys ? `"${entry.key}"` : entry.key}
                  </span>
                  <span className="text-muted-foreground">: </span>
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
              {index < entries.length - 1 && <span className="text-muted-foreground">,</span>}
            </div>
          ))}
        </div>
      ) : (
        <button
          type="button"
          className="mx-1 h-4.5 min-h-4.5 cursor-pointer rounded-xs border-0 bg-transparent px-0.5 font-mono text-xs leading-4.5 font-normal text-muted-foreground"
          onClick={() => {
            setExpanded(true)
          }}
        >
          {t("detail.breadcrumbs.itemsCount", { count: entries.length })}
        </button>
      )}
      <span className="text-muted-foreground">{close}</span>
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
  if (!Predicate.isObjectOrArray(value)) {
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
