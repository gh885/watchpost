import { IconChevron } from "@sentry/icons/chevron"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { IssueDateRange } from "#/domains/issues/controls/IssueDateRange.tsx"
import { IssueEnvironmentFilter } from "#/domains/issues/controls/SearchableFilterMenu.tsx"
import { issueQueries } from "#/domains/issues/queries.ts"
import { formatIssueSearchTokenError } from "#/domains/issues/search/errors.ts"
import { eventSearchSections } from "#/domains/issues/search/event-filters.ts"
import type { IssueDetailSearch, IssueDetailSearchPatch } from "#/domains/issues/search/params.ts"
import { parseEventSearchTokens } from "#/domains/issues/search/query.ts"
import { SearchBar } from "@/components/search/search-bar.tsx"
import { ButtonGroup } from "@/components/ui/button-group.tsx"
import { Button } from "@/components/ui/button.tsx"

export function IssueDetailToolbar({
  projectId,
  search,
  onSearchChange,
  asideOpen,
  onToggleAside,
  showSearch = true,
}: {
  readonly projectId: ProjectId
  readonly search: IssueDetailSearch
  readonly onSearchChange: (patch: IssueDetailSearchPatch) => void
  readonly asideOpen: boolean
  readonly onToggleAside: () => void
  readonly showSearch?: boolean
}) {
  const { t } = useTranslation("issues")
  const queryClient = useQueryClient()
  const values = (
    useQuery(issueQueries.tagValues(projectId, "environment")).data?.values ?? []
  ).map((item) => item.value)
  const tagKeys = useQuery(issueQueries.tagKeys(projectId)).data?.keys ?? []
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
      {showSearch && (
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
            formatTokenError={(token) => formatIssueSearchTokenError(token, t)}
          />
        </div>
      )}
      {!showSearch && <div className="min-w-0 flex-1" />}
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
