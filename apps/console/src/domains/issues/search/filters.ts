import type { QueryClient } from "@tanstack/react-query"
import {
  EVENT_TYPE_VALUES,
  ISSUE_CATEGORY_VALUES,
  ISSUE_TYPE_VALUES,
  LEVEL_VALUES,
} from "@watchpost/contract"
import { EVENT_SEARCH_FIELD_KEYS, EVENT_SEARCH_KNOWN_KEYS } from "@watchpost/issues"
import type { TFunction } from "i18next"

import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import type { SearchFilterKeyOption, SearchFilterKeySection } from "@/index.ts"

import {
  customTagKeyOptions,
  hasFilterValuesLoader,
  tagValuesLoader,
  type TagCount,
} from "./suggestions.ts"

const QUICK_DATE_VALUES = ["-1h", "-24h", "-7d", "-30d"] as const

const BUILTIN_EVENT_TAG_KEYS = [
  "environment",
  "release",
  "user",
  "browser",
  "os",
  "device",
  "url",
  "transaction",
  "trace",
  "platform",
  "level",
  "interface_type",
] as const

const KNOWN_ISSUE_SEARCH_KEYS = new Set([
  "is",
  "status",
  "level",
  "priority",
  "issue.priority",
  "environment",
  "assigned",
  "release",
  "has",
  "times_seen",
  "timesseen",
  "user_count",
  "usercount",
  "affectedusers",
  "affected_users",
  "users_seen",
  "usersseen",
  "first_seen",
  "firstseen",
  "age",
  "last_seen",
  "lastseen",
  "date",
  "issue.category",
  "category",
  "issue.type",
  "type",
  "issue_category",
  "issue_type",
])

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

const issueKeyOptions = (
  t: TFunction<"issues">,
  assignedFacets: readonly TagCount[],
  members: readonly OrganizationMember[],
): readonly SearchFilterKeyOption[] => {
  const memberById = new Map(members.map((item) => [item.id, item] as const))
  const assignedOptions = assignedFacets.map((facet) => {
    const member = memberById.get(facet.value)
    return {
      value: facet.value,
      label: member?.name ?? member?.email ?? facet.value,
      count: facet.count,
    }
  })
  return [
    {
      key: "is",
      type: "string",
      description: t("search.keyIs"),
      values: [
        {
          value: "unresolved",
          label: t("feed.queryUnresolved"),
          description: t("search.isUnresolved"),
        },
        { value: "resolved", description: t("search.isResolved") },
        { value: "ignored", description: t("search.isIgnored") },
        { value: "assigned", description: t("search.isAssigned") },
        { value: "unassigned", description: t("search.isUnassigned") },
        { value: "new", description: t("search.isNew") },
        { value: "ongoing", description: t("search.isOngoing") },
        { value: "escalating", description: t("search.isEscalating") },
        { value: "regressed", description: t("search.isRegressed") },
      ],
    },
    {
      key: "status",
      type: "string",
      description: t("search.keyStatus"),
      values: [
        { value: "unresolved", description: t("search.isUnresolved") },
        { value: "resolved", description: t("search.isResolved") },
        { value: "ignored", description: t("search.isIgnored") },
      ],
    },
    {
      key: "assigned",
      description: t("search.assignedDescription"),
      values: [{ value: "none", description: t("feed.unassigned") }, ...assignedOptions],
    },
    {
      key: "priority",
      description: t("search.keyPriority"),
      values: [
        { value: "high", label: t("feed.high") },
        { value: "medium", label: t("feed.medium") },
        { value: "low", label: t("feed.low") },
      ],
    },
    {
      key: "issue.category",
      description: t("search.keyIssueCategory"),
      values: ISSUE_CATEGORY_VALUES.map((value) => ({
        value,
        description:
          value === "performance" ? t("search.categoryPerformance") : t("search.categoryError"),
      })),
    },
    {
      key: "issue.type",
      description: t("search.keyIssueType"),
      values: ISSUE_TYPE_VALUES.map((value) => ({ value, description: value })),
    },
    {
      key: "times_seen",
      type: "number",
      description: t("search.keyTimesSeen"),
    },
    {
      key: "user_count",
      type: "number",
      description: t("search.keyUserCount"),
    },
  ]
}

const eventFilterKeyOptions = (t: TFunction<"issues">): readonly SearchFilterKeyOption[] => [
  {
    key: "level",
    description: t("search.keyLevel"),
    values: LEVEL_VALUES.map((value) => ({ value })),
  },
  {
    key: "first_seen",
    type: "date",
    description: t("search.keyFirstSeen"),
    values: QUICK_DATE_VALUES.map((value) => ({ value })),
  },
  {
    key: "last_seen",
    type: "date",
    description: t("search.keyLastSeen"),
    values: QUICK_DATE_VALUES.map((value) => ({ value })),
  },
]

const eventTagKeyOptions = ({
  queryClient,
  t,
  projectId,
  customKeys,
}: {
  readonly queryClient: QueryClient
  readonly t: TFunction<"issues">
  readonly projectId: string | undefined
  readonly customKeys: readonly TagCount[]
}): readonly SearchFilterKeyOption[] => [
  {
    key: "environment",
    description: t("search.keyEnvironment"),
    getValues: tagValuesLoader(queryClient, projectId, "environment"),
  },
  {
    key: "release",
    description: t("search.keyRelease"),
    getValues: tagValuesLoader(queryClient, projectId, "release"),
  },
  {
    key: "has",
    description: t("search.keyHas"),
    getValues: hasFilterValuesLoader({
      queryClient,
      projectId,
      builtinKeys: BUILTIN_EVENT_TAG_KEYS,
      isKnownKey: (key) => KNOWN_ISSUE_SEARCH_KEYS.has(key),
    }),
  },
  ...customTagKeyOptions({
    queryClient,
    t,
    projectId,
    customKeys,
    isKnownKey: (key) => KNOWN_ISSUE_SEARCH_KEYS.has(key),
  }),
]

export const issueSearchSections = ({
  queryClient,
  t,
  projectId,
  assignedFacets,
  members,
  customKeys,
}: {
  readonly queryClient: QueryClient
  readonly t: TFunction<"issues">
  readonly projectId: string | undefined
  readonly assignedFacets: readonly TagCount[]
  readonly members: readonly OrganizationMember[]
  readonly customKeys: readonly TagCount[]
}): readonly SearchFilterKeySection[] => [
  { label: t("search.sectionIssues"), keys: issueKeyOptions(t, assignedFacets, members) },
  { label: t("search.sectionEventFilters"), keys: eventFilterKeyOptions(t) },
  {
    label: t("search.sectionEventTags"),
    keys: eventTagKeyOptions({ queryClient, t, projectId, customKeys }),
  },
]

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
  readonly projectId: string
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
