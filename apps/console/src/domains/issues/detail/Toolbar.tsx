import { IconChevron } from "@sentry/icons/chevron"
import { IconSearch } from "@sentry/icons/search"
import type { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Button, ButtonGroup, InputGroup, InputGroupAddon, InputGroupInput } from "@/index.ts"
import { IssueDateRange } from "#/domains/issues/IssueDateRange.tsx"
import { IssueEnvironmentFilter } from "#/domains/issues/IssueEnvironmentFilter.tsx"
import { useIssueTagValues } from "#/domains/issues/queries.ts"
import type { IssueDetailSearch, IssueDetailSearchPatch } from "#/domains/issues/search.ts"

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
  const environments = useIssueTagValues(userId, projectId, "environment")
  const values = (environments.data?.values ?? []).map((item) => item.value)
  return (
    <div className="console-issue-detail-toolbar">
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
          onChange={(value) => {
            onSearchChange({
              range: value.range,
              start: value.start,
              end: value.end,
              eventId: undefined,
            })
          }}
        />
      </ButtonGroup>
      <div className="console-issue-detail-search">
        <InputGroup>
          <InputGroupAddon>
            <IconSearch aria-hidden="true" className="size-4" />
          </InputGroupAddon>
          <InputGroupInput
            aria-label={t("detail.toolbar.filterEvents")}
            placeholder={t("detail.toolbar.filterEvents")}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
            }}
          />
        </InputGroup>
      </div>
      <div className="console-issue-detail-aside" data-open={asideOpen}>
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
