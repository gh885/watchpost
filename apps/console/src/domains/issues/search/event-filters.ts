import type { QueryClient } from "@tanstack/react-query"
import {
  EVENT_SEARCH_FIELD_KEYS,
  EVENT_SEARCH_KNOWN_KEYS,
  EVENT_TYPE_VALUES,
  LEVEL_VALUES,
  type ProjectId,
} from "@watchpost/contract"
import type { TFunction } from "i18next"

import type { SearchFilterKeyOption, SearchFilterKeySection } from "@/components/search/query.ts"

import { QUICK_DATE_VALUES } from "./issue-filters.ts"
import {
  customTagKeyOptions,
  hasFilterValuesLoader,
  tagValuesLoader,
  type TagCount,
} from "./suggestions.ts"

const NON_TAG_FIELD_KEYS = new Set<string>(["id", "title", "event.type", "level", "timestamp"])

type IssuesLabel = (t: TFunction<"issues">) => string

const eventFieldLabels: Readonly<Record<(typeof EVENT_SEARCH_FIELD_KEYS)[number], IssuesLabel>> = {
  id: (t) => t("detail.eventSearch.keyId"),
  title: (t) => t("detail.eventSearch.keyTitle"),
  "event.type": (t) => t("detail.eventSearch.keyType"),
  level: (t) => t("search.keyLevel"),
  release: (t) => t("search.keyRelease"),
  transaction: (t) => t("detail.eventSearch.keyTransaction"),
  trace: (t) => t("detail.eventSearch.keyTrace"),
  user: (t) => t("detail.eventSearch.keyUser"),
  browser: (t) => t("detail.eventSearch.keyBrowser"),
  os: (t) => t("detail.eventSearch.keyOs"),
  device: (t) => t("detail.eventSearch.keyDevice"),
  url: (t) => t("detail.eventSearch.keyUrl"),
  platform: (t) => t("detail.eventSearch.keyPlatform"),
  timestamp: (t) => t("detail.eventSearch.keyTimestamp"),
}

const eventFieldDescription = (
  key: (typeof EVENT_SEARCH_FIELD_KEYS)[number],
  t: TFunction<"issues">,
): string => eventFieldLabels[key](t)

const eventFieldKeyOptions = (
  queryClient: QueryClient,
  t: TFunction<"issues">,
  projectId: ProjectId,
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
    if (!NON_TAG_FIELD_KEYS.has(key)) {
      return { key, description, getValues: tagValuesLoader(queryClient, projectId, key) }
    }
    return { key, type: "string" as const, description }
  })

export const eventSearchSections = ({
  queryClient,
  t,
  projectId,
  customKeys,
}: {
  readonly queryClient: QueryClient
  readonly t: TFunction<"issues">
  readonly projectId: ProjectId
  readonly customKeys: readonly TagCount[]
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
