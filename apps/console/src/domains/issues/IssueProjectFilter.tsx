import { IconCheckmark } from "@sentry/icons/checkmark"
import { IconChevron } from "@sentry/icons/chevron"
import { IconSearch } from "@sentry/icons/search"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@watchpost/ui"
import type { Project } from "#/shared/api/client.ts"
import { IssueFilterHeading } from "./IssueFilterHeading.tsx"
import { ProjectIcon } from "./ProjectIcon.tsx"

export function IssueProjectFilter({
  projects,
  projectId,
  onChange,
}: {
  readonly projects: ReadonlyArray<Project>
  readonly projectId: string | undefined
  readonly onChange: (projectId: string) => void
}) {
  const { t } = useTranslation("issues")
  const [query, setQuery] = useState("")
  const project = projects.find((item) => item.projectId === projectId)
  const matches = projects.filter((item) => item.slug.toLowerCase().includes(query.toLowerCase()))
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) setQuery("")
      }}
    >
      <DropdownMenuTrigger
        data-slot="button"
        className="console-project-filter"
        render={<Button variant="outline" size="lg" />}
      >
        <ProjectIcon platform={project?.platform} />
        <span className="truncate">{project?.slug ?? t("feed.allProjects")}</span>
        <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent data-issue-filter="project" align="start" sideOffset={6}>
        <DropdownMenuGroup>
          <IssueFilterHeading title={t("filters.projects")} hint={t("filters.projectsHint")} />
          <div
            data-slot="issue-filter-search"
            onKeyDown={(event) => {
              if (
                event.key !== "Escape" &&
                event.key !== "Tab" &&
                event.key !== "ArrowDown" &&
                event.key !== "ArrowUp"
              )
                event.stopPropagation()
            }}
          >
            <InputGroup>
              <InputGroupAddon>
                <IconSearch aria-hidden="true" size="xs" />
              </InputGroupAddon>
              <InputGroupInput
                autoFocus
                aria-label={t("filters.searchProjects")}
                placeholder={t("filters.search")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </InputGroup>
          </div>
          {matches.map((item) => (
            <DropdownMenuCheckboxItem
              key={item.projectId}
              checked={item.projectId === projectId}
              closeOnClick
              onCheckedChange={() => onChange(item.projectId)}
            >
              <span
                data-slot="issue-filter-check"
                data-checked={item.projectId === projectId}
                aria-hidden="true"
              >
                {item.projectId === projectId ? <IconCheckmark size="xs" /> : null}
              </span>
              <ProjectIcon platform={item.platform} />
              <span className="truncate">{item.slug}</span>
            </DropdownMenuCheckboxItem>
          ))}
          {matches.length === 0 ? (
            <div data-slot="issue-filter-empty">{t("filters.noProjects")}</div>
          ) : null}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
