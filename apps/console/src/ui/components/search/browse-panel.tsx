import { cn } from "cn"
import * as React from "react"
import { useTranslation } from "react-i18next"

import {
  tokenKeysOf,
  type SearchFilterKeyOption,
  type SearchSuggestion,
  type SearchTabEntry,
  type SearchToken,
} from "./query.ts"

function RecentQueryTokens({
  query,
  parseQuery,
}: {
  readonly query: string
  readonly parseQuery: (query: string) => SearchToken[]
}) {
  const tokens = React.useMemo(() => parseQuery(query), [parseQuery, query])
  const keys = React.useMemo(() => tokenKeysOf(tokens), [tokens])
  return (
    <span data-slot="search-bar-recent-query" className="flex items-center gap-0.5 overflow-hidden">
      {tokens.map((token, index) =>
        token.type === "filter" ? (
          <span
            key={keys[index]}
            data-slot="search-bar-recent-token"
            className="inline-flex h-5.5 flex-none items-center rounded-sm bg-background px-1.5 text-body leading-4 text-foreground"
          >
            <span>
              {token.negated ? "!" : ""}
              {token.key}
              {token.operator ?? ""}
            </span>
            <span
              data-slot="search-bar-preview-value"
              className="inline-flex h-5.5 items-center rounded-r-md bg-background px-1.5 text-body leading-4 text-accent-foreground"
            >
              {token.value}
            </span>
          </span>
        ) : (
          <span
            key={keys[index]}
            data-slot="search-bar-recent-token"
            className="inline-flex h-5.5 flex-none items-center rounded-sm bg-background px-1.5 text-body leading-4 text-foreground"
          >
            {token.value}
          </span>
        ),
      )}
    </span>
  )
}

export function SearchBrowsePanel({
  panelId,
  ariaLabel,
  tokens,
  tokenKeys,
  tabs,
  activeTab,
  browseItems,
  browseIndex,
  detailKey,
  parseQuery,
  footer,
  onPickPreviewToken,
  onSelectTab,
  onFocusInput,
  onHoverItem,
  onLeaveList,
  onSelectSuggestion,
}: {
  readonly panelId: string
  readonly ariaLabel: string
  readonly tokens: readonly SearchToken[]
  readonly tokenKeys: readonly string[]
  readonly tabs: readonly SearchTabEntry[]
  readonly activeTab: string
  readonly browseItems: readonly SearchSuggestion[]
  readonly browseIndex: number
  readonly detailKey?: SearchFilterKeyOption | undefined
  readonly parseQuery: (query: string) => SearchToken[]
  readonly footer?: React.ReactNode | undefined
  readonly onPickPreviewToken: (key: string, negated: boolean) => void
  readonly onSelectTab: (tab: string) => void
  readonly onFocusInput: () => void
  readonly onHoverItem: (index: number) => void
  readonly onLeaveList: () => void
  readonly onSelectSuggestion: (suggestion: SearchSuggestion) => void
}) {
  const { t } = useTranslation("common")
  return (
    <div
      id={panelId}
      data-slot="search-bar-panel"
      data-browse=""
      aria-label={ariaLabel}
      className="absolute inset-x-0 z-50 grid w-auto overflow-hidden rounded-b-lg border border-border bg-overlay p-0 shadow-popup"
    >
      {tokens.length > 0 ? (
        <div
          data-slot="search-bar-preview"
          className="flex flex-wrap gap-0.5 bg-surface px-2.5 py-2"
        >
          {tokens.map((token, index) =>
            token.type === "filter" ? (
              <button
                key={tokenKeys[index]}
                type="button"
                data-slot="search-bar-preview-token"
                className="inline-flex h-5.5 cursor-pointer items-center gap-0.5 border-0 bg-transparent p-0 text-body leading-4 whitespace-nowrap text-foreground"
                onMouseDown={(event) => {
                  event.preventDefault()
                  onPickPreviewToken(token.key, token.negated)
                }}
              >
                <span
                  data-slot="search-bar-preview-key"
                  className="inline-flex h-5.5 items-center rounded-l-md bg-background px-1.5 text-body leading-4"
                >
                  {token.negated ? "!" : ""}
                  {token.key}
                  {token.operator ?? ""}
                </span>
                <span
                  data-slot="search-bar-preview-value"
                  className="inline-flex h-5.5 items-center rounded-r-md bg-background px-1.5 text-body leading-4 text-accent-foreground"
                >
                  {token.value}
                </span>
              </button>
            ) : (
              <span
                key={tokenKeys[index]}
                data-slot="search-bar-preview-token"
                data-type="text"
                className="inline-flex h-5.5 cursor-default items-center rounded-md bg-background px-1.5 text-body leading-4 whitespace-nowrap text-foreground"
              >
                {token.value}
              </span>
            ),
          )}
        </div>
      ) : null}
      <div
        role="tablist"
        data-slot="search-bar-tabs"
        aria-label={ariaLabel}
        className="flex flex-wrap gap-0.5 px-1.5 py-1"
      >
        {tabs.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={entry.id === activeTab}
            data-active={entry.id === activeTab || undefined}
            className="h-6 cursor-pointer rounded-sm border-0 bg-transparent px-3 text-caption font-normal leading-4 whitespace-nowrap text-muted-foreground hover:bg-hover hover:text-foreground aria-selected:bg-accent-muted aria-selected:font-medium aria-selected:text-accent-foreground"
            onMouseDown={(event) => {
              event.preventDefault()
              if (entry.id !== activeTab) {
                onSelectTab(entry.id)
              } else {
                onFocusInput()
              }
            }}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <div
        data-slot="search-bar-browser"
        data-details={activeTab === "recent" ? undefined : true}
        className="grid min-h-0 overflow-hidden"
      >
        <div
          tabIndex={-1}
          role="listbox"
          data-slot="search-bar-key-list"
          aria-label={tabs.find((entry) => entry.id === activeTab)?.label}
          className="overflow-y-auto pt-1 pb-2"
          onMouseLeave={onLeaveList}
        >
          {browseItems.map((item, index) => {
            const isActive = index === browseIndex
            return (
              <div
                tabIndex={-1}
                key={item.kind === "recent" ? `recent:${item.query}` : `key:${item.filterKey.key}`}
                id={`${panelId}-option-browse-${index}`}
                role="option"
                aria-selected={isActive}
                data-slot="search-bar-key-row"
                data-active={isActive || undefined}
                className="mx-1.5 flex h-9 cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-body leading-4 text-foreground"
                onMouseEnter={() => {
                  onHoverItem(index)
                }}
                onMouseDown={(event) => {
                  event.preventDefault()
                  onSelectSuggestion(item)
                }}
              >
                {item.kind === "recent" ? (
                  <RecentQueryTokens query={item.query} parseQuery={parseQuery} />
                ) : (
                  <>
                    <span data-slot="search-bar-key-label" className="min-w-0 truncate">
                      {item.filterKey.label ?? item.filterKey.key}
                    </span>
                    <span
                      data-slot="search-bar-key-type"
                      data-type={item.filterKey.type ?? "string"}
                      className={cn(
                        "flex-none text-body leading-4",
                        item.filterKey.type === "date"
                          ? "text-destructive"
                          : "text-accent-foreground",
                      )}
                    >
                      {item.filterKey.type ?? "string"}
                    </span>
                  </>
                )}
              </div>
            )
          })}
        </div>
        {activeTab === "recent" ? null : (
          <div
            data-slot="search-bar-details"
            className="min-h-45 overflow-y-auto border-l border-surface-raised px-3.5 py-2.5"
          >
            {detailKey === undefined ? (
              <div
                data-slot="search-bar-details-empty"
                className="flex h-full flex-col items-center justify-center gap-1.5 p-4 text-center text-body leading-normal text-muted-foreground"
              >
                <p className="max-w-58">{t("search.noFilterSelected")}</p>
                <p className="max-w-58">{t("search.filterDetailsHint")}</p>
              </div>
            ) : (
              <div data-slot="search-bar-detail" className="flex flex-col gap-0.5">
                <div
                  data-slot="search-bar-detail-heading"
                  className="flex flex-col gap-0.5 font-medium"
                >
                  <span>{detailKey.label ?? detailKey.key}</span>
                  <span
                    data-slot="search-bar-key-type"
                    data-type={detailKey.type}
                    className={cn(
                      "flex-none text-body leading-4",
                      detailKey.type === "date" ? "text-destructive" : "text-accent-foreground",
                    )}
                  >
                    {detailKey.type ?? "string"}
                  </span>
                </div>
                {detailKey.description !== undefined && detailKey.description !== "" ? (
                  <>
                    <span
                      data-slot="search-bar-detail-label"
                      className="mt-2 leading-4 text-muted-foreground"
                    >
                      {t("search.detailsDescription")}
                    </span>
                    <p
                      data-slot="search-bar-detail-text"
                      className="text-body leading-normal text-foreground"
                    >
                      {detailKey.description}
                    </p>
                  </>
                ) : null}
              </div>
            )}
          </div>
        )}
      </div>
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
