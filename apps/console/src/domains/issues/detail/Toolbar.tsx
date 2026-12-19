import { IconChevron } from "@sentry/icons/chevron"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { EVENT_TYPE_VALUES, LEVEL_VALUES } from "@watchpost/contract"
import { EVENT_SEARCH_FIELD_KEYS, EVENT_SEARCH_KNOWN_KEYS } from "@watchpost/issues"
import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"

import { IssueDateRange } from "#/domains/issues/IssueDateRange.tsx"
import { useIssueTagKeys, useIssueTagValues } from "#/domains/issues/queries.ts"
import { issueSearchLabels } from "#/domains/issues/search-labels.ts"
import { parseEventSearchTokens } from "#/domains/issues/search-query.ts"
import {
  customTagKeyOptions,
  hasFilterValuesLoader,
  tagValuesLoader,
} from "#/domains/issues/search-suggestions.ts"
import type { IssueDetailSearch, IssueDetailSearchPatch } from "#/domains/issues/search.ts"
import { IssueEnvironmentFilter } from "#/domains/issues/SearchableFilterMenu.tsx"
import {
  Button,
  ButtonGroup,
  SearchBar,
  type SearchFilterKeyOption,
  type SearchFilterKeySection,
} from "@/index.ts"

const QUICK_DATE_VALUES = ["-1h", "-24h", "-7d", "-30d"] as const
const FIELD_VALUE_KEYS = [
  "release",
  "transaction",
  "trace",
  "user",
  "browser",
  "os",
  "device",
  "url",
  "platform",
] as const

const eventFieldDescription = (
  key: (typeof EVENT_SEARCH_FIELD_KEYS)[number],
  t: TFunction<"issues">,
) => {
  const descriptions: Readonly<Record<(typeof EVENT_SEARCH_FIELD_KEYS)[number], () => string>> = {
    id: () => t("detail.eventSearch.keyId"),
    title: () => t("detail.eventSearch.keyTitle"),
    "event.type": () => t("detail.eventSearch.keyType"),
    level: () => t("search.keyLevel"),
    release: () => t("search.keyRelease"),
    transaction: () => t("detail.eventSearch.keyTransaction"),
    trace: () => t("detail.eventSearch.keyTrace"),
    user: () => t("detail.eventSearch.keyUser"),
    browser: () => t("detail.eventSearch.keyBrowser"),
    os: () => t("detail.eventSearch.keyOs"),
    device: () => t("detail.eventSearch.keyDevice"),
    url: () => t("detail.eventSearch.keyUrl"),
    platform: () => t("detail.eventSearch.keyPlatform"),
    timestamp: () => t("detail.eventSearch.keyTimestamp"),
  }
  return descriptions[key]()
}

const eventFieldKeyOptions = (
  queryClient: QueryClient,
  t: TFunction<"issues">,
  projectId: string,
): readonly SearchFilterKeyOption[] =>
  EVENT_SEARCH_FIELD_KEYS.map((key) => {
    const description = eventFieldDescription(key, t)
    if (key === "event.type") {
      return { key, description, values: EVENT_TYPE_VALUES.map((value) => ({ value })) }
    }
    if (key === "level") {
      return { key, description, values: LEVEL_VALUES.map((value) => ({ value })) }
    }
    if (key === "timestamp") {
      return {
        key,
        type: "date" as const,
        description,
        values: QUICK_DATE_VALUES.map((value) => ({ value })),
      }
    }
    if (FIELD_VALUE_KEYS.some((value) => value === key)) {
      return { key, description, getValues: tagValuesLoader(queryClient, projectId, key) }
    }
    return { key, type: "string" as const, description }
  })

const eventSearchSections = ({
  queryClient,
  t,
  projectId,
  customKeys,
}: {
  readonly queryClient: QueryClient
  readonly t: TFunction<"issues">
  readonly projectId: string
  readonly customKeys: readonly { readonly value: string; readonly count: number }[]
}): readonly SearchFilterKeySection[] => {
  const known = new Set(EVENT_SEARCH_KNOWN_KEYS)
  return [
    {
      label: t("detail.eventSearch.sectionFields"),
      keys: [
        ...eventFieldKeyOptions(queryClient, t, projectId),
        {
          key: "has",
          description: t("detail.eventSearch.keyHas"),
          getValues: hasFilterValuesLoader({
            queryClient,
            projectId,
            builtinKeys: EVENT_SEARCH_FIELD_KEYS,
            isKnownKey: (key) => known.has(key),
          }),
        },
      ],
    },
    {
      label: t("detail.eventSearch.sectionTags"),
      keys: customTagKeyOptions({
        queryClient,
        t,
        projectId,
        customKeys,
        isKnownKey: (key) => known.has(key),
      }),
    },
  ]
}

export function IssueDetailToolbar({
  projectId,
  search,
  onSearchChange,
  asideOpen,
  onToggleAside,
}: {
  readonly projectId: string
  readonly search: IssueDetailSearch
  readonly onSearchChange: (patch: IssueDetailSearchPatch) => void
  readonly asideOpen: boolean
  readonly onToggleAside: () => void
}) {
  const { t } = useTranslation("issues")
  const queryClient = useQueryClient()
  const values = (useIssueTagValues(projectId, "environment").data?.values ?? []).map(
    (item) => item.value,
  )
  const tagKeys = useIssueTagKeys(projectId).data?.keys ?? []
  const sections = eventSearchSections({ queryClient, t, projectId, customKeys: tagKeys })
  return (
    <div className="flex min-h-9 shrink-0 items-center gap-1.5">
      <ButtonGroup>
        <IssueEnvironmentFilter
          values={values}
          value={search.environment}
          onChange={(environment) => {
            onSearchChange({ environment, eventId: undefined })
          }}
        />
        <IssueDateRange
          search={search}
          onChange={({ range, start, end }) => {
            onSearchChange({ range, start, end, eventId: undefined })
          }}
        />
      </ButtonGroup>
      <div className="console-issue-detail-search flex min-w-0 flex-1">
        <SearchBar
          id="issue-event-search"
          scopeKey={projectId}
          className="min-w-0 flex-1"
          ariaLabel={t("detail.toolbar.filterEvents")}
          placeholder={t("detail.toolbar.filterEvents")}
          value={search.query ?? ""}
          parseQuery={parseEventSearchTokens}
          filterKeySections={sections}
          onChange={(query) => {
            onSearchChange({ query: query === "" ? undefined : query, eventId: undefined })
          }}
          labels={issueSearchLabels(t)}
        />
      </div>
      <div
        className="console-issue-detail-aside relative z-1 ml-auto flex shrink-0 items-center"
        data-open={asideOpen}
      >
        <Button
          variant="ghost"
          size="icon"
          aria-label={asideOpen ? t("detail.toolbar.hideAside") : t("detail.toolbar.showAside")}
          aria-expanded={asideOpen}
          aria-controls="issue-detail-rail"
          onClick={onToggleAside}
        >
          <IconChevron
            aria-hidden="true"
            isDouble
            direction={asideOpen ? "right" : "left"}
            size="xs"
          />
        </Button>
      </div>
    </div>
  )
}
