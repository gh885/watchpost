import type { QueryClient } from "@tanstack/react-query"
import {
  ISSUE_CATEGORY_VALUES,
  ISSUE_TYPE_VALUES,
  LEVEL_VALUES,
  type ProjectId,
} from "@watchpost/contract"
import type { TFunction } from "i18next"

import type { OrganizationMember } from "#/auth/organization.ts"
import type { SearchFilterKeyOption, SearchFilterKeySection } from "@/components/search/query.ts"

import {
  customTagKeyOptions,
  hasFilterValuesLoader,
  tagValuesLoader,
  type TagCount,
} from "./suggestions.ts"

export const QUICK_DATE_VALUES = ["-1h", "-24h", "-7d", "-30d"] as const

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
  readonly projectId: ProjectId | undefined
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
  readonly projectId: ProjectId | undefined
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
