import { IconCheckmark } from "@sentry/icons/checkmark"
import { IconChevron } from "@sentry/icons/chevron"
import { IconSearch } from "@sentry/icons/search"
import type { ProjectId, ProjectListItem } from "@watchpost/contract"
import { Option } from "effect"
import { useState, type ReactElement, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { ProjectIcon } from "#/domains/projects/ProjectIcon.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group.tsx"

import { IssueFilterHeading } from "./IssueFilterHeading.tsx"

type FilterOption = {
  readonly key: string
  readonly searchText: string
  readonly checked: boolean
  readonly label: ReactNode
  readonly onSelect: () => void
}

function SearchableFilterMenu({
  filter,
  trigger,
  triggerContent,
  title,
  hint,
  action,
  searchLabel,
  emptyLabel,
  closeOnClick,
  options,
}: {
  readonly filter: string
  readonly trigger: ReactElement
  readonly triggerContent: ReactNode
  readonly title: string
  readonly hint: string
  readonly action?: ReactNode
  readonly searchLabel: string
  readonly emptyLabel: string
  readonly closeOnClick: boolean
  readonly options: readonly FilterOption[]
}) {
  const { t } = useTranslation("issues")
  const [query, setQuery] = useState("")
  const matches = options.filter((option) => option.searchText.includes(query.toLowerCase()))
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) setQuery("")
      }}
    >
      <DropdownMenuTrigger data-slot="button" render={trigger}>
        {triggerContent}
        <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent data-issue-filter={filter} align="start" sideOffset={6}>
        <DropdownMenuGroup>
          <IssueFilterHeading title={title} hint={hint} action={action} />
          <InputGroup data-slot="issue-filter-search">
            <InputGroupAddon>
              <IconSearch aria-hidden="true" size="xs" />
            </InputGroupAddon>
            <InputGroupInput
              aria-label={searchLabel}
              placeholder={t("filters.search")}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
              }}
              onKeyDown={(e) => {
                if (!["Escape", "Tab", "ArrowDown", "ArrowUp"].includes(e.key)) e.stopPropagation()
              }}
            />
          </InputGroup>
          {matches.map((option) => (
            <DropdownMenuCheckboxItem
              key={option.key}
              checked={option.checked}
              closeOnClick={closeOnClick}
              onCheckedChange={option.onSelect}
            >
              <span
                data-slot="issue-filter-check"
                data-checked={option.checked}
                aria-hidden="true"
                className={
                  option.checked
                    ? "inline-flex size-4 flex-none items-center justify-center rounded-xs border border-embossed-accent-chonk bg-embossed-accent text-on-vibrant-light"
                    : "inline-flex size-4 flex-none items-center justify-center rounded-xs border border-border bg-transparent-neutral text-on-vibrant-light"
                }
              >
                {option.checked && <IconCheckmark size="xs" />}
              </span>
              {option.label}
            </DropdownMenuCheckboxItem>
          ))}
          {matches.length === 0 && (
            <div data-slot="issue-filter-empty" className="px-2 py-4 text-xs text-muted-foreground">
              {emptyLabel}
            </div>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function IssueEnvironmentFilter({
  values,
  value,
  onChange,
}: {
  readonly values: readonly string[]
  readonly value: string | undefined
  readonly onChange: (value: string | undefined) => void
}) {
  const { t } = useTranslation("issues")
  const selected = value?.split(",").filter(Boolean) ?? []
  const selectedSet = new Set(selected)
  const allSelected =
    selected.length === 0 ||
    (values.length > 0 &&
      selected.length === values.length &&
      values.every((e) => selectedSet.has(e)))
  const shown =
    selected[0] !== undefined && selected[0].length + (selected[1]?.length ?? 0) <= 23
      ? selected.slice(0, 2)
      : selected.slice(0, 1)
  const remaining = allSelected ? 0 : selected.length - shown.length
  return (
    <SearchableFilterMenu
      filter="environment"
      trigger={<Button variant="outline" size="lg" className="min-w-26 max-w-44" />}
      triggerContent={
        <>
          <span className="truncate">{allSelected ? t("feed.allEnvs") : shown.join(", ")}</span>
          {remaining > 0 && (
            <span
              data-slot="issue-filter-count"
              className="flex-none rounded-sm bg-neutral-muted px-1 py-px text-micro leading-4 text-muted-foreground"
            >{`+${remaining}`}</span>
          )}
        </>
      }
      title={t("filters.environments")}
      hint={t("filters.environmentsHint")}
      action={
        selected.length > 0 && (
          <Button
            data-slot="issue-filter-reset"
            variant="ghost"
            size="xs"
            onClick={() => {
              onChange(undefined)
            }}
          >
            {t("filters.reset")}
          </Button>
        )
      }
      searchLabel={t("filters.searchEnvironments")}
      emptyLabel={t("filters.noEnvironments")}
      closeOnClick={false}
      options={[...new Set([...values, ...selected])].map((env) => {
        const checked = selectedSet.has(env)
        return {
          key: env,
          searchText: env.toLowerCase(),
          checked,
          label: <span className="truncate">{env}</span>,
          onSelect: () => {
            const next = checked ? selected.filter((item) => item !== env) : [...selected, env]
            onChange(next.length > 0 ? next.join(",") : undefined)
          },
        }
      })}
    />
  )
}

export function IssueProjectFilter({
  projects,
  projectId,
  onChange,
}: {
  readonly projects: readonly ProjectListItem[]
  readonly projectId: ProjectId | undefined
  readonly onChange: (projectId: ProjectId) => void
}) {
  const { t } = useTranslation("issues")
  const project = projects.find((item) => item.projectId === projectId)
  return (
    <SearchableFilterMenu
      filter="project"
      trigger={<Button variant="outline" size="lg" className="min-w-36 max-w-52" />}
      triggerContent={
        <>
          <ProjectIcon platform={project && Option.getOrUndefined(project.platform)} />
          <span className="truncate">{project?.slug ?? t("feed.allProjects")}</span>
        </>
      }
      title={t("filters.projects")}
      hint={t("filters.projectsHint")}
      searchLabel={t("filters.searchProjects")}
      emptyLabel={t("filters.noProjects")}
      closeOnClick
      options={projects.map((item) => ({
        key: item.projectId,
        searchText: item.slug.toLowerCase(),
        checked: item.projectId === projectId,
        label: (
          <>
            <ProjectIcon platform={Option.getOrUndefined(item.platform)} />
            <span className="truncate">{item.slug}</span>
          </>
        ),
        onSelect: () => {
          onChange(item.projectId)
        },
      }))}
    />
  )
}
