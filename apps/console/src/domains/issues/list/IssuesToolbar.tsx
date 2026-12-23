import { IconMegaphone } from "@sentry/icons/megaphone"
import { IconSeer } from "@sentry/icons/seer"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { ProjectId, ProjectListItem } from "@watchpost/contract"
import { Option, Schema } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import type { OrganizationMember } from "#/auth/organization.ts"
import { IssueDateRange } from "#/domains/issues/controls/IssueDateRange.tsx"
import {
  IssueEnvironmentFilter,
  IssueProjectFilter,
} from "#/domains/issues/controls/SearchableFilterMenu.tsx"
import { issueQueries } from "#/domains/issues/queries.ts"
import { formatIssueSearchTokenError } from "#/domains/issues/search/errors.ts"
import { issueSearchSections } from "#/domains/issues/search/issue-filters.ts"
import type { IssuesSearch, IssuesSearchPatch } from "#/domains/issues/search/params.ts"
import { parseIssueSearchTokens } from "#/domains/issues/search/query.ts"
import { useStoredState } from "#/shared/storage.ts"
import { SearchBar } from "@/components/search/search-bar.tsx"
import { ButtonGroup } from "@/components/ui/button-group.tsx"
import { Button } from "@/components/ui/button.tsx"
import { toast } from "@/components/ui/toast.tsx"

import { IssueSort } from "./IssueSort.tsx"
import { SaveIssueViewDialog } from "./SaveIssueViewDialog.tsx"

const RECENT_SEARCH_LIMIT = 10
const EMPTY_RECENT_SEARCHES: readonly string[] = []
const decodeRecentSearches = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Array(Schema.String)),
)
const parseRecentSearches = (raw: Option.Option<string>): readonly string[] =>
  Option.flatMap(raw, decodeRecentSearches).pipe(Option.getOrElse(() => EMPTY_RECENT_SEARCHES))
const serializeRecentSearches = (queries: readonly string[]): string =>
  JSON.stringify(queries.slice(0, RECENT_SEARCH_LIMIT))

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
  readonly projectId: ProjectId | undefined
  readonly userId: string | undefined
  readonly members: readonly OrganizationMember[]
  readonly onChange: (value: IssuesSearchPatch, replace?: boolean) => void
}) {
  const { t } = useTranslation("issues")
  const queryClient = useQueryClient()
  const assignedFacets = useQuery(issueQueries.tagValues(projectId, "assigned"))
  const envValues = (
    useQuery(issueQueries.tagValues(projectId, "environment")).data?.values ?? []
  ).map((facet) => facet.value)
  const tagKeys = useQuery(issueQueries.tagKeys(projectId)).data?.keys ?? []
  const recentKey = `watchpost:recent-issue-searches:${userId ?? "anonymous"}:${projectId ?? "all"}`
  const [recentQueries, , updateRecentQueries] = useStoredState(
    recentKey,
    parseRecentSearches,
    serializeRecentSearches,
    EMPTY_RECENT_SEARCHES,
  )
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
        placeholder={search.query === "" ? t("search.placeholder") : undefined}
        value={search.query ?? "is:unresolved"}
        parseQuery={parseIssueSearchTokens}
        onChange={(query) => {
          onChange({ query }, true)
        }}
        filterKeySections={filterKeySections}
        recentQueries={recentQueries}
        onSubmitQuery={(query) => {
          updateRecentQueries((previous) =>
            [query, ...previous.filter((item) => item !== query)].slice(0, RECENT_SEARCH_LIMIT),
          )
        }}
        formatTokenError={(token) => formatIssueSearchTokenError(token, t)}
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
          disabled={projectId === undefined || userId === undefined || userId === ""}
          onClick={() => {
            setSaveOpen(true)
          }}
        >
          {t("feed.saveAs")}
        </Button>
      </div>
      {saveOpen && projectId !== undefined && (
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
