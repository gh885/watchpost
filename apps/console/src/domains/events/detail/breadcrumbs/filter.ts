import { epochSecondsToDate } from "@watchpost/contract"
import { Array, Option } from "effect"
import type { TFunction } from "i18next"

import { filterTypeKey, typeFilterLabel, type BreadcrumbSort, type FilterOption } from "./format.ts"
import type { BreadcrumbView } from "./parse.ts"

export function breadcrumbFilterOptions(
  crumbs: readonly BreadcrumbView[],
  t: TFunction<"issues">,
): readonly FilterOption[] {
  const types = Array.dedupe(crumbs.map((crumb) => filterTypeKey(crumb.type))).toSorted(
    (left, right) => typeFilterLabel(left, t).localeCompare(typeFilterLabel(right, t)),
  )
  const presentLevels = Array.getSomes(crumbs.map((crumb) => crumb.level))
  const levels = Array.dedupe(presentLevels).toSorted((left, right) => left.localeCompare(right))
  return [
    ...types.map((type): FilterOption => ({
      kind: "type",
      value: `type-${type}`,
      type,
      label: typeFilterLabel(type, t),
    })),
    ...levels.map((level): FilterOption => ({
      kind: "level",
      value: `level-${level}`,
      level,
      label: level,
    })),
  ]
}

export function filterAndSortBreadcrumbs(
  crumbs: readonly BreadcrumbView[],
  options: {
    readonly sort: BreadcrumbSort
    readonly filters: readonly string[]
    readonly search: string
  },
): readonly BreadcrumbView[] {
  const ordered = options.sort === "oldest" ? crumbs : crumbs.toReversed()
  const typeFilters = new Set(
    options.filters.filter((filter) => filter.startsWith("type-")).map((filter) => filter.slice(5)),
  )
  const levelFilters = new Set(
    options.filters
      .filter((filter) => filter.startsWith("level-"))
      .map((filter) => filter.slice(6)),
  )
  const filtered = ordered.filter((crumb) => {
    if (typeFilters.size > 0 && !typeFilters.has(filterTypeKey(crumb.type))) return false
    if (levelFilters.size > 0) {
      if (Option.isNone(crumb.level) || !levelFilters.has(crumb.level.value)) return false
    }
    return true
  })
  const term = options.search.trim().toLowerCase()
  if (term === "") return filtered
  return filtered.filter((crumb) => {
    const parts = [
      crumb.type,
      Option.getOrElse(crumb.category, () => ""),
      Option.getOrElse(crumb.message, () => ""),
      Option.getOrElse(crumb.level, () => ""),
      Option.match(crumb.data, {
        onNone: () => "",
        onSome: (data) => JSON.stringify(data),
      }),
      Option.match(crumb.timestamp, {
        onNone: () => "",
        onSome: (value) => epochSecondsToDate(value).toISOString(),
      }),
    ]
    return parts.join(" ").toLowerCase().includes(term)
  })
}
