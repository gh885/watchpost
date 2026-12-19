import { IconMegaphone } from "@sentry/icons/megaphone"
import { IconSeer } from "@sentry/icons/seer"
import { useQueryClient } from "@tanstack/react-query"
import type { ProjectListItem } from "@watchpost/contract"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import { Button, ButtonGroup, SearchBar, toast } from "@/index.ts"

import { IssueDateRange } from "./IssueDateRange.tsx"
import { IssueSort } from "./IssueSort.tsx"
import { useIssueTagKeys, useIssueTagValues } from "./queries.ts"
import { loadRecentSearches, recordRecentSearch } from "./recent-searches.ts"
import { SaveIssueViewDialog } from "./SaveIssueViewDialog.tsx"
import { issueSearchSections } from "./search-filters.ts"
import { issueSearchLabels } from "./search-labels.ts"
import { parseIssueSearchTokens } from "./search-query.ts"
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
