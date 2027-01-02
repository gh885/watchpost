import type { ProjectId, ProjectListItem } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { parseProjectId } from "#/shared/api/ids.ts"
import { Input } from "@/components/ui/input.tsx"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.tsx"

import { EVENTS_SEARCH_DEFAULTS, type EventsSearch, type EventsSearchPatch } from "./search.ts"

export function EventsToolbar({
  search,
  projects,
  projectId,
  onChange,
}: {
  readonly search: EventsSearch
  readonly projects: readonly ProjectListItem[]
  readonly projectId: ProjectId | undefined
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

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Select
        items={projectsById}
        value={projectId !== undefined && projectId in projectsById ? projectId : null}
        onValueChange={(next) => {
          if (typeof next !== "string") return
          const parsed = parseProjectId(next)
          if (parsed !== false) onChange({ projectId: parsed })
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
      {(
        [
          ["environment", t("filters.environment.all")],
          ["release", t("filters.release.all")],
        ] as const
      ).map(([field, label]) => (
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
      ))}
      <Select
        items={ranges}
        value={search.range}
        onValueChange={(next) => {
          onChange({
            range: next === "24h" || next === "all" ? next : EVENTS_SEARCH_DEFAULTS.range,
          })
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
