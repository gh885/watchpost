import { IconMegaphone } from "@sentry/icons/megaphone"
import { IconSeer } from "@sentry/icons/seer"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { LEVEL_VALUES, type ProjectListItem } from "@watchpost/contract"
import type { TFunction } from "i18next"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import {
  Button,
  ButtonGroup,
  SearchBar,
  toast,
  type SearchFilterKeyOption,
  type SearchFilterKeySection,
} from "@/index.ts"

import { IssueDateRange } from "./IssueDateRange.tsx"
import { IssueSort } from "./IssueSort.tsx"
import { useIssueTagKeys, useIssueTagValues } from "./queries.ts"
import { loadRecentSearches, recordRecentSearch } from "./recent-searches.ts"
import { SaveIssueViewDialog } from "./SaveIssueViewDialog.tsx"
import { issueSearchLabels } from "./search-labels.ts"
import { parseIssueSearchTokens } from "./search-query.ts"
import {
  customTagKeyOptions,
  hasFilterValuesLoader,
  tagValuesLoader,
  type TagCount,
} from "./search-suggestions.ts"
import type { IssuesSearch, IssuesSearchPatch } from "./search.ts"
import { IssueEnvironmentFilter, IssueProjectFilter } from "./SearchableFilterMenu.tsx"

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
const KNOWN_SEARCH_KEYS = new Set([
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
])

const issueKeyOptions = (
  t: TFunction<"issues">,
  assignedFacets: readonly TagCount[],
  members: readonly OrganizationMember[],
): readonly SearchFilterKeyOption[] => {
  const assignedOptions = assignedFacets.map((facet) => {
    const member = members.find((item) => item.id === facet.value)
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
      isKnownKey: (key) => KNOWN_SEARCH_KEYS.has(key),
    }),
  },
  ...customTagKeyOptions({
    queryClient,
    t,
    projectId,
    customKeys,
    isKnownKey: (key) => KNOWN_SEARCH_KEYS.has(key),
  }),
]

const issueSearchSections = ({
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

export function IssuesToolbar({
  search,
  projects,
  projectId,
  userId,
  members,
  onChange,
}: {
  readonly search: IssuesSearch
  readonly projects: readonly ProjectListItem[]
  readonly projectId: string | undefined
  readonly userId: string | undefined
  readonly members: readonly OrganizationMember[]
  readonly onChange: (value: IssuesSearchPatch, replace?: boolean) => void
}) {
  const { t } = useTranslation("issues")
  const queryClient = useQueryClient()
  const assignedFacets = useIssueTagValues(projectId, "assigned")
  const envValues = (useIssueTagValues(projectId, "environment").data?.values ?? []).map(
    (facet) => facet.value,
  )
  const tagKeys = useIssueTagKeys(projectId).data?.keys ?? []
  const recentKey = `watchpost:recent-issue-searches:${userId ?? "anonymous"}:${projectId ?? "all"}`
  const [recentState, setRecentState] = useState(() => ({
    key: recentKey,
    queries: loadRecentSearches(recentKey),
  }))
  const recentQueries =
    recentState.key === recentKey ? recentState.queries : loadRecentSearches(recentKey)
  const [saveOpen, setSaveOpen] = useState(false)
  const filterKeySections = issueSearchSections({
    queryClient,
    t,
    projectId,
    assignedFacets: assignedFacets.data?.values ?? [],
    members,
    customKeys: tagKeys,
  })

  return (
    <div className="console-feed-toolbar mb-4 grid min-w-0 items-start gap-2">
      <ButtonGroup className="console-feed-filters">
        <IssueProjectFilter
          projects={projects}
          projectId={projectId}
          onChange={(nextProjectId) => {
            onChange({ projectId: nextProjectId, environment: undefined })
          }}
        />
        <IssueEnvironmentFilter
          values={envValues}
          value={search.environment}
          onChange={(environment) => {
            onChange({ environment })
          }}
        />
        <IssueDateRange search={search} onChange={onChange} />
      </ButtonGroup>
      <SearchBar
        id="issue-search"
        scopeKey={projectId ?? "all"}
        className="console-feed-search min-w-0"
        ariaLabel={t("search.placeholder")}
        {...(search.query === "" ? { placeholder: t("search.placeholder") } : {})}
        value={search.query ?? "is:unresolved"}
        parseQuery={parseIssueSearchTokens}
        onChange={(query) => {
          onChange({ query }, true)
        }}
        filterKeySections={filterKeySections}
        recentQueries={recentQueries}
        recentLabel={t("search.recentLabel")}
        onSubmitQuery={(query) => {
          setRecentState({ key: recentKey, queries: recordRecentSearch(recentKey, query) })
        }}
        footer={
          <>
            <Button
              variant="outline"
              size="xs"
              data-accent=""
              onMouseDown={(event) => {
                event.preventDefault()
              }}
              onClick={() => {
                toast.add({ title: t("feed.seerUnavailable") })
              }}
            >
              <IconSeer aria-hidden="true" className="size-3 shrink-0" />
              {t("search.askAI")}
            </Button>
            <Button
              variant="outline"
              size="xs"
              onMouseDown={(event) => {
                event.preventDefault()
              }}
              onClick={() => {
                toast.add({ title: t("feed.feedbackUnavailable") })
              }}
            >
              <IconMegaphone aria-hidden="true" className="size-3 shrink-0" />
              {t("feed.feedback")}
            </Button>
          </>
        }
        labels={issueSearchLabels(t)}
      />
      <div className="console-feed-sort-save flex items-start gap-2 justify-self-end">
        <IssueSort
          value={search.sort}
          onChange={(sort) => {
            onChange({ sort })
          }}
        />
        <Button
          className="min-w-20"
          size="lg"
          disabled={
            projectId === undefined || projectId === "" || userId === undefined || userId === ""
          }
          onClick={() => {
            setSaveOpen(true)
          }}
        >
          {t("feed.saveAs")}
        </Button>
      </div>
      {saveOpen && projectId !== undefined && projectId !== "" && (
        <SaveIssueViewDialog
          search={search}
          projectId={projectId}
          onClose={() => {
            setSaveOpen(false)
          }}
        />
      )}
    </div>
  )
}
