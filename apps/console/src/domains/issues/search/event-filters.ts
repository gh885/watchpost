import type { QueryClient } from "@tanstack/react-query"
import { EVENT_TYPE_VALUES, LEVEL_VALUES, type ProjectId } from "@watchpost/contract"
import { EVENT_SEARCH_FIELD_KEYS, EVENT_SEARCH_KNOWN_KEYS } from "@watchpost/issues"
import type { TFunction } from "i18next"

import type { SearchFilterKeyOption, SearchFilterKeySection } from "@/index.ts"

import { QUICK_DATE_VALUES } from "./issue-filters.ts"
import {
  customTagKeyOptions,
  hasFilterValuesLoader,
  tagValuesLoader,
  type TagCount,
} from "./suggestions.ts"

const EVENT_FIELD_VALUE_KEYS = [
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
): string => {
  switch (key) {
    case "id":
      return t("detail.eventSearch.keyId")
    case "title":
      return t("detail.eventSearch.keyTitle")
    case "event.type":
      return t("detail.eventSearch.keyType")
    case "level":
      return t("search.keyLevel")
    case "release":
      return t("search.keyRelease")
    case "transaction":
      return t("detail.eventSearch.keyTransaction")
    case "trace":
      return t("detail.eventSearch.keyTrace")
    case "user":
      return t("detail.eventSearch.keyUser")
    case "browser":
      return t("detail.eventSearch.keyBrowser")
    case "os":
      return t("detail.eventSearch.keyOs")
    case "device":
      return t("detail.eventSearch.keyDevice")
    case "url":
      return t("detail.eventSearch.keyUrl")
    case "platform":
      return t("detail.eventSearch.keyPlatform")
    case "timestamp":
      return t("detail.eventSearch.keyTimestamp")
    default:
      return key satisfies never
  }
}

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
    if (EVENT_FIELD_VALUE_KEYS.some((value) => value === key)) {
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
