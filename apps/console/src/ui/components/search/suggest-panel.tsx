import { IconClock } from "@sentry/icons/clock"
import { cn } from "cn"
import type * as React from "react"
import { useTranslation } from "react-i18next"

import {
  ComboboxCollection,
  ComboboxGroup,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
} from "@/components/ui/combobox.tsx"
import { Spinner } from "@/components/ui/spinner.tsx"

import { searchSuggestionKey, type SearchSuggestion, type SuggestionGroup } from "./query.ts"

export function SearchSuggestPanel({
  ariaLabel,
  groups,
  draft,
  asyncLoading,
  footer,
}: {
  readonly ariaLabel: string
  readonly groups: readonly SuggestionGroup[]
  readonly draft: string
  readonly asyncLoading: boolean
  readonly footer?: React.ReactNode | undefined
}) {
  const { t } = useTranslation("common")
  const hasItems = groups.some((group) => group.items.length > 0)

  return (
    <>
      <ComboboxList aria-label={ariaLabel}>
        {groups.map((group, groupIndex) => (
          <ComboboxGroup key={group.label ?? groupIndex} items={group.items}>
            {group.label !== undefined && group.label !== "" && draft === "" ? (
              <ComboboxLabel data-slot="search-bar-section">{group.label}</ComboboxLabel>
            ) : null}
            <ComboboxCollection>
              {(suggestion: SearchSuggestion) => (
                <ComboboxItem
                  key={searchSuggestionKey(suggestion)}
                  value={suggestion}
                  data-slot="search-bar-option"
                >
                  {suggestion.kind === "recent" && (
                    <span
                      data-slot="search-bar-option-label"
                      className="flex min-w-0 items-center gap-2"
                    >
                      <IconClock aria-hidden="true" className="size-3.5 shrink-0" />
                      <span className="truncate">{suggestion.query}</span>
                    </span>
                  )}
                  {suggestion.kind === "key" && (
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
                  )}
                  {suggestion.kind === "value" && (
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
                </ComboboxItem>
              )}
            </ComboboxCollection>
          </ComboboxGroup>
        ))}
      </ComboboxList>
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
    </>
  )
}
