import { IconChevron } from "@sentry/icons/chevron"
import type { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { IssueDateRange } from "#/domains/issues/IssueDateRange.tsx"
import { useIssueTagValues } from "#/domains/issues/queries.ts"
import type { IssueDetailSearch, IssueDetailSearchPatch } from "#/domains/issues/search.ts"
import { IssueEnvironmentFilter } from "#/domains/issues/SearchableFilterMenu.tsx"
import { SearchInput } from "#/shared/ui/SearchInput.tsx"
import { Button, ButtonGroup } from "@/index.ts"

export function IssueDetailToolbar({
  userId,
  projectId,
  search,
  onSearchChange,
  asideOpen,
  onToggleAside,
}: {
  readonly userId: Option.Option<string>
  readonly projectId: string
  readonly search: IssueDetailSearch
  readonly onSearchChange: (patch: IssueDetailSearchPatch) => void
  readonly asideOpen: boolean
  readonly onToggleAside: () => void
}) {
  const { t } = useTranslation("issues")
  const [query, setQuery] = useState("")
  const values = (useIssueTagValues(userId, projectId, "environment").data?.values ?? []).map(
    (item) => item.value,
  )
  return (
    <div className="flex h-9 shrink-0 items-center gap-1.5">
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
      <div className="console-issue-detail-search flex min-w-0 flex-1">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={t("detail.toolbar.filterEvents")}
        />
      </div>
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
