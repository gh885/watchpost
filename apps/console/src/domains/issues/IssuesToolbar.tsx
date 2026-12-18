import { LEVEL_VALUES } from "@watchpost/contract"
import { Option } from "effect"
import { useCallback, useState } from "react"
import { useTranslation } from "react-i18next"

import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import { callApi, type ProjectListItem } from "#/shared/api/client.ts"
import { decodeProjectId } from "#/shared/api/ids.ts"
import { Button, ButtonGroup, SearchBar, toast } from "@/index.ts"

import { IssueDateRange } from "./IssueDateRange.tsx"
import { IssueSort } from "./IssueSort.tsx"
import { useIssueTagValues } from "./queries.ts"
import { loadRecentSearches, recordRecentSearch } from "./recent-searches.ts"
import { SaveIssueViewDialog } from "./SaveIssueViewDialog.tsx"
import { issueSearchErrorMessage } from "./search-errors.ts"
import type { IssuesSearch, IssuesSearchPatch } from "./search.ts"
import { IssueEnvironmentFilter, IssueProjectFilter } from "./SearchableFilterMenu.tsx"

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
  const userOption = Option.fromUndefinedOr(userId)
  const assignedFacets = useIssueTagValues(userOption, projectId ?? "", "assigned")
  const envValues = (
    useIssueTagValues(userOption, projectId ?? "", "environment").data?.values ?? []
  ).map((facet) => facet.value)
  const recentKey = `watchpost:recent-issue-searches:${userId ?? "anonymous"}:${projectId ?? "all"}`
  const [recentState, setRecentState] = useState(() => ({
    key: recentKey,
    queries: loadRecentSearches(recentKey),
  }))
  const recentQueries =
    recentState.key === recentKey ? recentState.queries : loadRecentSearches(recentKey)
  const [saveOpen, setSaveOpen] = useState(false)

  const loadTagValues = useCallback(
    async (key: string, searchTerm: string, signal?: AbortSignal) => {
      if (projectId === undefined || projectId === "") return []
      try {
        return (
          await callApi(
            (api) =>
              api.issues.getIssueTagValues({
                params: { projectId: decodeProjectId(projectId) },
                query: { key, ...(searchTerm !== "" ? { search: searchTerm } : {}), limit: 20 },
              }),
            signal,
          )
        ).values
      } catch {
        return []
      }
    },
    [projectId],
  )

  const filterKeySections = [
    {
      label: t("search.sectionIssues"),
      keys: [
        {
          key: "is",
          type: "string" as const,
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
          key: "assigned",
          description: t("search.assignedDescription"),
          getValues: (searchTerm: string) => {
            const wanted = searchTerm.toLowerCase()
            const options = (assignedFacets.data?.values ?? [])
              .map((facet) => {
                const member = members.find((item) => item.id === facet.value)
                return {
                  value: facet.value,
                  label: member?.name ?? member?.email ?? facet.value,
                  count: facet.count,
                }
              })
              .filter(
                (o) =>
                  o.value.toLowerCase().includes(wanted) || o.label.toLowerCase().includes(wanted),
              )
            return Promise.resolve([
              { value: "none", description: t("feed.unassigned") },
              ...options,
            ])
          },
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
      ],
    },
    {
      label: t("search.sectionEventFilters"),
      keys: [
        {
          key: "level",
          description: t("search.keyLevel"),
          values: LEVEL_VALUES.map((value) => ({ value })),
        },
      ],
    },
    {
      label: t("search.sectionEventTags"),
      keys: [
        {
          key: "environment",
          description: t("search.keyEnvironment"),
          getValues: (searchTerm: string, signal?: AbortSignal) =>
            loadTagValues("environment", searchTerm, signal),
        },
      ],
    },
  ]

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
        key={projectId ?? "all"}
        id="issue-search"
        className="console-feed-search min-w-0"
        ariaLabel={t("search.placeholder")}
        placeholder={search.query === "" ? t("search.placeholder") : undefined}
        value={search.query ?? "is:unresolved"}
        onChange={(query) => {
          onChange({ query }, true)
        }}
        filterKeySections={filterKeySections}
        recentQueries={recentQueries}
        recentLabel={t("search.recentLabel")}
        onSubmitQuery={(query) => {
          setRecentState({ key: recentKey, queries: recordRecentSearch(recentKey, query) })
        }}
        onAskAI={() => {
          toast.add({ title: t("feed.seerUnavailable") })
        }}
        onFeedback={() => {
          toast.add({ title: t("feed.feedbackUnavailable") })
        }}
        labels={{
          recentTab: t("search.recentTab"),
          allTab: t("search.allTab"),
          noFilterSelected: t("search.noFilterSelected"),
          filterDetailsHint: t("search.filterDetailsHint"),
          description: t("search.detailsDescription"),
          askAI: t("search.askAI"),
          feedback: t("feed.feedback"),
          clearAll: t("feed.clear"),
          loading: t("search.loading"),
          equals: t("search.equals"),
          doesNotEqual: t("search.doesNotEqual"),
          editKey: (token) =>
            t("search.editKey", { key: token.type === "filter" ? token.key : token.value }),
          editValue: (token) =>
            t("search.editValue", { key: token.type === "filter" ? token.key : token.value }),
          removeToken: (token) =>
            token.type === "filter"
              ? t("search.removeFilter", { key: token.key, value: token.value })
              : t("search.removeText", { value: token.value }),
          tokenError: (token) =>
            token.invalid === undefined
              ? ""
              : issueSearchErrorMessage(
                  token.invalid,
                  token.type === "filter" ? token.key : undefined,
                  token.type === "filter" ? token.value : undefined,
                  t,
                ),
        }}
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
          userId={userId}
          onClose={() => {
            setSaveOpen(false)
          }}
        />
      )}
    </div>
  )
}
