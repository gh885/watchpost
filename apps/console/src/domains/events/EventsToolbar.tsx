import { useTranslation } from "react-i18next"

import type { ProjectListItem } from "#/shared/api/client.ts"
import { Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/index.ts"

import type { EventsSearch, EventsSearchPatch } from "./search.ts"

export function EventsToolbar({
  search,
  projects,
  projectId,
  onChange,
}: {
  readonly search: EventsSearch
  readonly projects: readonly ProjectListItem[]
  readonly projectId: string | undefined
  readonly onChange: (value: EventsSearchPatch) => void
}) {
  const { t } = useTranslation("common")
  const { t: ti } = useTranslation("issues")
  const ranges = {
    "24h": ti("feed.range24h"),
    "14d": ti("feed.range14d"),
    all: t("filters.range.all"),
  }
  const projectsById = Object.fromEntries(
    projects.map((project) => [project.projectId, project.slug]),
  )
  const inputs = ["environment", "release"] as const
  return (
    <div className="flex flex-wrap items-center gap-2 mb-4">
      <Select
        items={projectsById}
        value={projectId !== undefined && projectId in projectsById ? projectId : null}
        onValueChange={(next) => {
          if (typeof next === "string") onChange({ projectId: next })
        }}
        disabled={projects.length === 0}
      >
        <SelectTrigger>
          <SelectValue placeholder={t("projects.select")} />
        </SelectTrigger>
        <SelectContent>
          {projects.map((project) => (
            <SelectItem key={project.projectId} value={project.projectId}>
              {project.slug}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {inputs.map((field) => {
        const label = t(field === "environment" ? "filters.environment.all" : "filters.release.all")
        return (
          <Input
            key={field}
            className="w-44"
            aria-label={label}
            placeholder={label}
            value={search[field] ?? ""}
            onChange={(event) => {
              const value = event.target.value || undefined
              onChange(field === "environment" ? { environment: value } : { release: value })
            }}
          />
        )
      })}
      <Select
        items={ranges}
        value={search.range ?? "14d"}
        onValueChange={(next) => {
          onChange({ range: next === "24h" || next === "all" ? next : "14d" })
        }}
      >
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(ranges).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
