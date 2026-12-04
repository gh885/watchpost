import { IconChevron } from "@sentry/icons/chevron"
import { IconClose } from "@sentry/icons/close"
import { IconSearch } from "@sentry/icons/search"
import { IconSort } from "@sentry/icons/sort"
import { useNavigate } from "@tanstack/react-router"
import type { ComponentProps, ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import {
  Button,
  ButtonGroup,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  InputGroup,
  InputGroupInput,
} from "@watchpost/ui"

import type { IssuesSearch } from "./model.ts"
import { PREVIEW_PROJECT } from "./preview.ts"
import { ProjectIcon } from "./ProjectIcon.tsx"

export function IssuesToolbar({
  search,
  projectSelected,
  onProjectSelectedChange,
  environment,
  onEnvironmentChange,
}: {
  readonly search: IssuesSearch
  readonly projectSelected: boolean
  readonly onProjectSelectedChange: (value: boolean) => void
  readonly environment: string
  readonly onEnvironmentChange: (value: string) => void
}) {
  const { t } = useTranslation("issues")
  const navigate = useNavigate({ from: "/issues/" })
  const query = search.query ?? "is:unresolved"
  const unresolved = query === "is:unresolved"
  const options = {
    environment: { all: t("feed.allEnvs"), production: t("feed.production") },
    range: { "24h": t("feed.range24h"), "14d": t("feed.range14d") },
    sort: {
      recommended: t("sort.recommended"),
      lastSeen: t("columns.lastSeen"),
      events: t("columns.eventCount"),
    },
  }

  function updateSearch(next: Partial<IssuesSearch>, replace = false) {
    void navigate({ search: (previous) => ({ ...previous, ...next }), replace })
  }

  function radioFilter(
    name: keyof typeof options,
    value: string,
    onValueChange: (value: string) => void,
  ) {
    const labels: Record<string, string> = options[name]
    const sort = name === "sort"
    return (
      <DropdownMenu>
        <FilterTrigger className={sort ? undefined : `console-${name}-filter`}>
          {sort && <IconSort aria-hidden="true" className="size-3.5" />}
          {labels[value]}
        </FilterTrigger>
        <DropdownMenuContent
          align={sort ? "start" : undefined}
          className={sort ? "console-sort-menu" : undefined}
        >
          <DropdownMenuRadioGroup value={value} onValueChange={onValueChange}>
            {Object.entries(labels).map(([key, label]) => (
              <DropdownMenuRadioItem key={key} value={key}>
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  const clearQuery = (className?: string) => (
    <button
      className={className}
      aria-label={t("feed.clear")}
      onClick={() => updateSearch({ query: "" }, true)}
    >
      <IconClose aria-hidden="true" />
    </button>
  )

  return (
    <div className="console-feed-toolbar mb-4 grid min-w-0 items-start gap-2">
      <ButtonGroup className="console-feed-filters">
        <DropdownMenu>
          <FilterTrigger className="console-project-filter">
            <ProjectIcon />
            {projectSelected ? PREVIEW_PROJECT.slug : t("feed.allProjects")}
          </FilterTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuCheckboxItem
              checked={projectSelected}
              onCheckedChange={onProjectSelectedChange}
            >
              <ProjectIcon />
              {PREVIEW_PROJECT.slug}
            </DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {radioFilter("environment", environment, onEnvironmentChange)}
        {radioFilter("range", search.range ?? "14d", (value) =>
          updateSearch({ range: value === "24h" ? "24h" : "14d" }),
        )}
      </ButtonGroup>
      <InputGroup className="console-feed-search flex-1">
        <IconSearch className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        {unresolved && (
          <span className="flex h-5.5 flex-none items-center gap-1 rounded-sm py-0 px-1 bg-surface-raised">
            <span>{t("feed.queryIs")}</span>
            <span className="text-accent-foreground">{t("feed.queryUnresolved")}</span>
            {clearQuery("flex items-center ml-1")}
          </span>
        )}
        <InputGroupInput
          id="issue-search"
          aria-label={t("search.placeholder")}
          placeholder={unresolved ? undefined : t("search.placeholder")}
          value={unresolved ? "" : query}
          onChange={(event) => updateSearch({ query: event.target.value }, true)}
        />
        {query.length > 0 && !unresolved && clearQuery()}
      </InputGroup>
      <div className="console-feed-sort-save flex items-start gap-2">
        {radioFilter("sort", search.sort ?? "recommended", (value) =>
          updateSearch({ sort: value === "events" || value === "lastSeen" ? value : undefined }),
        )}
        <Button
          className="console-save-view"
          size="lg"
          disabled={search.query === undefined && search.sort === undefined}
          onClick={() => toast(t("feed.saveUnavailable"))}
        >
          {t("feed.saveAs")}
        </Button>
      </div>
    </div>
  )
}

function FilterTrigger({
  children,
  ...props
}: { readonly children: ReactNode } & Pick<
  ComponentProps<typeof DropdownMenuTrigger>,
  "className"
>) {
  return (
    <DropdownMenuTrigger
      data-slot="button"
      render={<Button variant="outline" size="lg" />}
      {...props}
    >
      {children}
      <IconChevron aria-hidden="true" direction="down" className="size-2.5 text-muted-foreground" />
    </DropdownMenuTrigger>
  )
}
