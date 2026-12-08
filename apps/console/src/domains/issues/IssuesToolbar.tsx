import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import { Button, ButtonGroup, SearchBar } from "@watchpost/ui"
import { toast } from "sonner"

import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import { request, type Project } from "#/shared/api/client.ts"
import { decodeProjectId } from "./queries.ts"
import { loadRecentSearches, recordRecentSearch } from "./recent-searches.ts"
import type { IssuesSearch } from "./search.ts"
import { IssueProjectFilter } from "./IssueProjectFilter.tsx"
import { IssueEnvironmentFilter } from "./IssueEnvironmentFilter.tsx"
import { IssueSort } from "./IssueSort.tsx"
import { IssueDateRange } from "./IssueDateRange.tsx"
import { SaveIssueViewDialog } from "./SaveIssueViewDialog.tsx"

export function IssuesToolbar({
  search,
  projects,
  projectId,
  userId,
  members,
  onChange,
}: {
  readonly search: IssuesSearch
  readonly projects: ReadonlyArray<Project>
  readonly projectId: string | undefined
  readonly userId: string | undefined
  readonly members: ReadonlyArray<OrganizationMember>
  readonly onChange: (value: Partial<IssuesSearch>, replace?: boolean) => void
}) {
  const { t } = useTranslation("issues")
  const recentKey = `watchpost:recent-issue-searches:${userId ?? "anonymous"}:${projectId ?? "all"}`
  const [recentQueries, setRecentQueries] = useState<string[]>([])
  useEffect(() => {
    setRecentQueries(loadRecentSearches(recentKey))
  }, [recentKey])

  const loadTagValues = useCallback(
    async (key: string, search: string) => {
      if (!projectId) return []
      try {
        const result = await request((api) =>
          api.issues.getIssueTagValues({
            params: { projectId: decodeProjectId(projectId) },
            query: { key, search: search || undefined, limit: 20 },
          }),
        )
        return result.values
      } catch {
        return []
      }
    },
    [projectId],
  )

  const [envValues, setEnvValues] = useState<string[]>([])
  useEffect(() => {
    let cancelled = false
    setEnvValues([])
    void loadTagValues("environment", "").then((values) => {
      if (!cancelled) setEnvValues(values.map((value) => value.value))
    })
    return () => {
      cancelled = true
    }
  }, [loadTagValues])
  const [saveOpen, setSaveOpen] = useState(false)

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
          getValues: async (search: string) => {
            const facets = await loadTagValues("assigned", "")
            const wanted = search.toLowerCase()
            const options = facets
              .map((facet) => {
                const member = members.find((item) => item.id === facet.value)
                return {
                  value: facet.value,
                  label: member?.name ?? member?.email ?? facet.value,
                  count: facet.count,
                }
              })
              .filter(
                (option) =>
                  option.value.toLowerCase().includes(wanted) ||
                  option.label.toLowerCase().includes(wanted),
              )
            return [{ value: "none", description: t("feed.unassigned") }, ...options]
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
          values: ["fatal", "error", "warning", "info", "debug"].map((value) => ({ value })),
        },
      ],
    },
    {
      label: t("search.sectionEventTags"),
      keys: [
        {
          key: "environment",
          description: t("search.keyEnvironment"),
          getValues: (search: string) => loadTagValues("environment", search),
        },
      ],
    },
  ]

  function updateSearch(next: Partial<IssuesSearch>, replace = false) {
    onChange(next, replace)
  }

  return (
    <div className="console-feed-toolbar mb-4 grid min-w-0 items-start gap-2">
      <ButtonGroup className="console-feed-filters">
        <IssueProjectFilter
          projects={projects}
          projectId={projectId}
          onChange={(projectId) => updateSearch({ projectId, environment: undefined })}
        />
        <IssueEnvironmentFilter
          values={envValues}
          value={search.environment}
          onChange={(environment) => updateSearch({ environment })}
        />
        <IssueDateRange search={search} onChange={updateSearch} />
      </ButtonGroup>
      <SearchBar
        key={projectId}
        id="issue-search"
        className="console-feed-search"
        ariaLabel={t("search.placeholder")}
        placeholder={search.query === "" ? t("search.placeholder") : undefined}
        value={search.query ?? "is:unresolved"}
        onChange={(query) => updateSearch({ query }, true)}
        filterKeySections={filterKeySections}
        recentQueries={recentQueries}
        recentLabel={t("search.recentLabel")}
        onSubmitQuery={(query) => setRecentQueries(recordRecentSearch(recentKey, query))}
        onAskAI={() => toast(t("feed.seerUnavailable"))}
        onFeedback={() => toast(t("feed.feedbackUnavailable"))}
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
        }}
      />
      <div className="console-feed-sort-save flex items-start gap-2">
        <IssueSort value={search.sort} onChange={(sort) => updateSearch({ sort })} />
        <Button
          className="console-save-view"
          size="lg"
          disabled={!projectId || !userId}
          onClick={() => setSaveOpen(true)}
        >
          {t("feed.saveAs")}
        </Button>
      </div>
      {saveOpen && projectId ? (
        <SaveIssueViewDialog
          search={search}
          projectId={projectId}
          userId={userId}
          onClose={() => setSaveOpen(false)}
        />
      ) : null}
    </div>
  )
}
