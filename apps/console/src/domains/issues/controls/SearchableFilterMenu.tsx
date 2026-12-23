import type { ProjectId, ProjectListItem } from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { ProjectIcon } from "#/domains/projects/ProjectIcon.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox.tsx"

import { IssueFilterHeading } from "./IssueFilterHeading.tsx"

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
  const [open, setOpen] = useState(false)
  const selected = value?.split(",").filter(Boolean) ?? []
  const selectedSet = new Set(selected)
  const items = [...new Set([...values, ...selected])]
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
    <Combobox
      multiple
      open={open}
      onOpenChange={setOpen}
      items={items}
      value={selected}
      onValueChange={(next) => {
        onChange(next.length > 0 ? next.join(",") : undefined)
      }}
    >
      <ComboboxTrigger
        data-slot="button"
        render={<Button variant="outline" size="lg" className="min-w-26 max-w-44" />}
      >
        <span className="truncate">{allSelected ? t("feed.allEnvs") : shown.join(", ")}</span>
        {remaining > 0 && (
          <Badge data-slot="issue-filter-count" className="h-4 text-micro">
            {`+${remaining}`}
          </Badge>
        )}
      </ComboboxTrigger>
      <ComboboxContent data-issue-filter="environment" align="start" sideOffset={6}>
        <IssueFilterHeading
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
        />
        <ComboboxInput
          aria-label={t("filters.searchEnvironments")}
          placeholder={t("filters.search")}
          showTrigger={false}
        />
        <ComboboxList>
          <ComboboxGroup>
            <ComboboxCollection>
              {(env: string) => (
                <ComboboxItem key={env} value={env}>
                  <span className="truncate">{env}</span>
                </ComboboxItem>
              )}
            </ComboboxCollection>
          </ComboboxGroup>
        </ComboboxList>
        <ComboboxEmpty>{t("filters.noEnvironments")}</ComboboxEmpty>
      </ComboboxContent>
    </Combobox>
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
  const [open, setOpen] = useState(false)
  const project = projects.find((item) => item.projectId === projectId) ?? null

  return (
    <Combobox
      open={open}
      onOpenChange={setOpen}
      items={projects}
      value={project}
      onValueChange={(next) => {
        if (next !== null) onChange(next.projectId)
        setOpen(false)
      }}
      itemToStringLabel={(item) => item.slug}
      itemToStringValue={(item) => item.projectId}
      isItemEqualToValue={(item, current) => item.projectId === current.projectId}
      filter={(item, query) => item.slug.toLowerCase().includes(query.trim().toLowerCase())}
    >
      <ComboboxTrigger
        data-slot="button"
        render={<Button variant="outline" size="lg" className="min-w-36 max-w-52" />}
      >
        <ProjectIcon platform={project ? Option.getOrUndefined(project.platform) : undefined} />
        <span className="truncate">{project?.slug ?? t("feed.allProjects")}</span>
      </ComboboxTrigger>
      <ComboboxContent data-issue-filter="project" align="start" sideOffset={6}>
        <IssueFilterHeading title={t("filters.projects")} hint={t("filters.projectsHint")} />
        <ComboboxInput
          aria-label={t("filters.searchProjects")}
          placeholder={t("filters.search")}
          showTrigger={false}
        />
        <ComboboxList>
          <ComboboxGroup>
            <ComboboxCollection>
              {(item: ProjectListItem) => (
                <ComboboxItem key={item.projectId} value={item}>
                  <ProjectIcon platform={Option.getOrUndefined(item.platform)} />
                  <span className="truncate">{item.slug}</span>
                </ComboboxItem>
              )}
            </ComboboxCollection>
          </ComboboxGroup>
        </ComboboxList>
        <ComboboxEmpty>{t("filters.noProjects")}</ComboboxEmpty>
      </ComboboxContent>
    </Combobox>
  )
}
