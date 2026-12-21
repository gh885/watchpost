import { IconClock } from "@sentry/icons/clock"
import { cn } from "cn"
import type * as React from "react"
import { useTranslation } from "react-i18next"

import { Spinner } from "@/components/ui/spinner.tsx"

import type { SearchSuggestion, SuggestionGroup } from "./query.ts"

export function SearchSuggestPanel({
  panelId,
  ariaLabel,
  groups,
  draft,
  clampedIndex,
  asyncLoading,
  footer,
  onHoverItem,
  onSelectSuggestion,
}: {
  readonly panelId: string
  readonly ariaLabel: string
  readonly groups: readonly SuggestionGroup[]
  readonly draft: string
  readonly clampedIndex: number
  readonly asyncLoading: boolean
  readonly footer?: React.ReactNode | undefined
  readonly onHoverItem: (index: number) => void
  readonly onSelectSuggestion: (suggestion: SearchSuggestion) => void
}) {
  const { t } = useTranslation("common")
  const groupOffsets = groups.map((_, groupIndex) =>
    groups.slice(0, groupIndex).reduce((offset, entry) => offset + entry.items.length, 0),
  )
  const hasItems = groups.some((group) => group.items.length > 0)

  return (
    <div
      id={panelId}
      role="listbox"
      data-slot="search-bar-panel"
      aria-label={ariaLabel}
      className="absolute left-0 z-50 w-max min-w-50 overflow-y-auto rounded-lg border border-border bg-overlay p-1 shadow-popup"
    >
      {groups.map((group, groupIndex) => (
        <div key={group.label ?? groupIndex} role="group" aria-label={group.label}>
          {group.label !== undefined && group.label !== "" && draft === "" ? (
            <div
              data-slot="search-bar-section"
              className="px-1 pt-1 pb-0.5 text-micro font-medium text-muted-foreground"
            >
              {group.label}
            </div>
          ) : null}
          {group.items.map((suggestion, localIndex) => {
            const itemIndex = (groupOffsets[groupIndex] ?? 0) + localIndex
            const isActive = itemIndex === clampedIndex
            const itemKey =
              suggestion.kind === "recent"
                ? `recent:${suggestion.query}`
                : suggestion.kind === "key"
                  ? `key:${suggestion.filterKey.key}`
                  : `value:${suggestion.filterKey.key}:${suggestion.value}`
            return (
              <div
                tabIndex={-1}
                key={itemKey}
                id={`${panelId}-option-${itemIndex}`}
                role="option"
                aria-selected={isActive}
                data-slot="search-bar-option"
                data-active={isActive || undefined}
                className="relative flex cursor-pointer flex-col gap-px rounded-md p-1.5"
                onMouseEnter={() => {
                  onHoverItem(itemIndex)
                }}
                onMouseDown={(event) => {
                  event.preventDefault()
                  onSelectSuggestion(suggestion)
                }}
              >
                {suggestion.kind === "recent" ? (
                  <span
                    data-slot="search-bar-option-label"
                    className="flex min-w-0 items-center gap-2"
                  >
                    <IconClock aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="truncate">{suggestion.query}</span>
                  </span>
                ) : suggestion.kind === "key" ? (
                  <>
                    <span data-slot="search-bar-option-label">
                      {suggestion.filterKey.label ?? suggestion.filterKey.key}
                    </span>
                    <span
                      data-slot="search-bar-key-type"
                      data-type={suggestion.filterKey.type ?? "string"}
                      className={cn(
                        "flex-none text-body leading-4",
                        suggestion.filterKey.type === "date"
                          ? "text-destructive"
                          : "text-accent-foreground",
                      )}
                    >
                      {suggestion.filterKey.type ?? "string"}
                    </span>
                  </>
                ) : (
                  <>
                    <span data-slot="search-bar-option-label">
                      <span data-slot="search-bar-option-key" className="text-muted-foreground">
                        {suggestion.filterKey.key}:
                      </span>
                      {suggestion.label}
                    </span>
                    {suggestion.description !== undefined && suggestion.description !== "" ? (
                      <span
                        data-slot="search-bar-option-description"
                        className="text-caption leading-normal text-muted-foreground"
                      >
                        {suggestion.description}
                      </span>
                    ) : null}
                    {suggestion.count !== undefined ? (
                      <span
                        data-slot="search-bar-option-count"
                        className="absolute top-1.5 right-1.5 text-micro text-muted-foreground tabular-nums"
                      >
                        {suggestion.count}
                      </span>
                    ) : null}
                  </>
                )}
              </div>
            )
          })}
        </div>
      ))}
      {asyncLoading && !hasItems ? (
        <div
          data-slot="search-bar-loading"
          className="flex items-center gap-1.5 p-1.5 text-caption text-muted-foreground"
        >
          <Spinner />
          {t("search.loading")}
        </div>
      ) : null}
      {footer === undefined || footer === null ? null : (
        <div
          data-slot="search-bar-footer"
          className="flex items-center justify-between gap-2 border-t border-border-secondary px-2.5 py-2"
        >
          {footer}
        </div>
      )}
    </div>
  )
}
