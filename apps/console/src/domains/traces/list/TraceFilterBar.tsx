import { IconChevron } from "@sentry/icons/chevron"
import { ISSUE_RANGE_VALUES, type ProjectId, type ProjectListItem } from "@watchpost/contract"
import type { TFunction } from "i18next"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import type { TraceRange } from "#/domains/traces/search.ts"
import { SearchInput } from "#/shared/ui/SearchInput.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"
import { Input } from "@/components/ui/input.tsx"

export type TraceFilterPatch = {
  readonly projectId?: ProjectId | undefined
  readonly scope?: "all" | undefined
  readonly environment?: string | undefined
  readonly release?: string | undefined
  readonly op?: string | undefined
  readonly range?: TraceRange | undefined
  readonly start?: number | undefined
  readonly end?: number | undefined
}

const rangeLabelOf = (t: TFunction<"traces">, range: Exclude<TraceRange, "custom">): string => {
  switch (range) {
    case "1h":
      return t("filters.range1h")
    case "24h":
      return t("filters.range24h")
    case "7d":
      return t("filters.range7d")
    case "14d":
      return t("filters.range14d")
    case "30d":
      return t("filters.range30d")
    default:
      return range satisfies never
  }
}

function TraceProjectMenu({
  projects,
  projectId,
  allowAll = false,
  allSelected = false,
  onChange,
  onSelectAll,
}: {
  readonly projects: readonly ProjectListItem[]
  readonly projectId: ProjectId | undefined
  readonly allowAll?: boolean
  readonly allSelected?: boolean
  readonly onChange: (projectId: ProjectId) => void
  readonly onSelectAll?: () => void
}) {
  const { t } = useTranslation("traces")
  const current = projects.find((project) => project.projectId === projectId)
  const label = allSelected ? t("filters.allProjects") : (current?.slug ?? t("filters.project"))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-slot="button"
        className="min-w-36 max-w-52"
        render={<Button variant="outline" size="lg" />}
      >
        <span className="truncate">{label}</span>
        <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6}>
        {allowAll && onSelectAll !== undefined && (
          <DropdownMenuItem onClick={onSelectAll}>
            <span className="truncate">{t("filters.allProjects")}</span>
          </DropdownMenuItem>
        )}
        {projects.map((project) => (
          <DropdownMenuItem
            key={project.projectId}
            onClick={() => {
              onChange(project.projectId)
            }}
          >
            <span className="truncate">{project.slug}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function TraceRangeMenu({
  value,
  onChange,
}: {
  readonly value: TraceRange | undefined
  readonly onChange: (range: TraceRange) => void
}) {
  const { t } = useTranslation("traces")
  const current = value ?? "14d"
  const options = ISSUE_RANGE_VALUES.filter(
    (range): range is Exclude<TraceRange, "custom"> => range !== "custom",
  )
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-slot="button" render={<Button variant="outline" size="lg" />}>
        <span>{current === "custom" ? t("filters.rangeCustom") : rangeLabelOf(t, current)}</span>
        <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6}>
        <DropdownMenuRadioGroup
          value={current}
          onValueChange={(next: string) => {
            const matched = options.find((range) => range === next)
            if (matched !== undefined) onChange(matched)
          }}
        >
          {options.map((range) => (
            <DropdownMenuRadioItem key={range} value={range} closeOnClick>
              {rangeLabelOf(t, range)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const TRANSACTION_STATUS_VALUES = [
  "ok",
  "cancelled",
  "unknown",
  "internal_error",
  "not_found",
  "deadline_exceeded",
] as const

export function TraceStatusMenu({
  value,
  onChange,
}: {
  readonly value: string | undefined
  readonly onChange: (value: string | undefined) => void
}) {
  const { t } = useTranslation("traces")
  const current = value ?? "all"
  const values = [...TRANSACTION_STATUS_VALUES]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-slot="button" render={<Button variant="outline" size="lg" />}>
        <span>{value ?? t("filters.allStatuses")}</span>
        <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6}>
        <DropdownMenuRadioGroup
          value={current}
          onValueChange={(next: string) => {
            onChange(next === "all" ? undefined : next)
          }}
        >
          <DropdownMenuRadioItem value="all" closeOnClick>
            {t("filters.allStatuses")}
          </DropdownMenuRadioItem>
          {values.map((status) => (
            <DropdownMenuRadioItem key={status} value={status} closeOnClick>
              {status}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function TraceTextFilter({
  label,
  value,
  width = "w-36",
  onChange,
}: {
  readonly label: string
  readonly value: string | undefined
  readonly width?: string
  readonly onChange: (value: string | undefined) => void
}) {
  return (
    <Input
      size="lg"
      className={width}
      aria-label={label}
      placeholder={label}
      value={value ?? ""}
      onChange={(event) => {
        const next = event.target.value
        onChange(next === "" ? undefined : next)
      }}
    />
  )
}

export function TraceSearchField({
  placeholder,
  value,
  onChange,
}: {
  readonly placeholder: string
  readonly value: string | undefined
  readonly onChange: (value: string | undefined) => void
}) {
  return (
    <SearchInput
      className="h-9 min-w-48 flex-1"
      placeholder={placeholder}
      value={value ?? ""}
      onChange={(next) => {
        onChange(next === "" ? undefined : next)
      }}
    />
  )
}

export function TraceFilterBar({
  projects,
  projectId,
  allowAllProjects = false,
  allProjectsSelected = false,
  search,
  showOp = false,
  onChange,
  children,
}: {
  readonly projects: readonly ProjectListItem[]
  readonly projectId: ProjectId
  readonly allowAllProjects?: boolean
  readonly allProjectsSelected?: boolean
  readonly search: {
    readonly environment?: string
    readonly release?: string
    readonly op?: string
    readonly range?: TraceRange
  }
  readonly showOp?: boolean
  readonly onChange: (patch: TraceFilterPatch) => void
  readonly children?: ReactNode
}) {
  const { t } = useTranslation("traces")
  return (
    <div className="flex flex-wrap items-center gap-2">
      <TraceProjectMenu
        projects={projects}
        projectId={projectId}
        allowAll={allowAllProjects}
        allSelected={allProjectsSelected}
        onSelectAll={() => {
          onChange({ scope: "all" })
        }}
        onChange={(next) => {
          onChange({ projectId: next, scope: undefined })
        }}
      />
      <TraceTextFilter
        label={t("filters.environment")}
        value={search.environment}
        onChange={(environment) => {
          onChange({ environment })
        }}
      />
      <TraceTextFilter
        label={t("filters.release")}
        value={search.release}
        width="w-44"
        onChange={(release) => {
          onChange({ release })
        }}
      />
      {showOp && (
        <TraceTextFilter
          label={t("filters.op")}
          value={search.op}
          onChange={(op) => {
            onChange({ op })
          }}
        />
      )}
      <TraceRangeMenu
        value={search.range}
        onChange={(range) => {
          onChange({ range, start: undefined, end: undefined })
        }}
      />
      {children}
    </div>
  )
}
