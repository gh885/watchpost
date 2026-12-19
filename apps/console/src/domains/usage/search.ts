import { USAGE_RANGES, type UsageRange } from "./queries.ts"
import type { UsageTransform } from "./UsageChart.tsx"

export type StatsSearch = {
  readonly range?: UsageRange
  readonly transform?: UsageTransform
  readonly clientDiscard?: boolean
}

export function parseStatsSearch(search: Record<string, unknown>): StatsSearch {
  const range = USAGE_RANGES.find((v) => v === search.range)
  const transform =
    search.transform === "cumulative" || search.transform === "periodic"
      ? search.transform
      : undefined
  return {
    ...(range === undefined ? {} : { range }),
    ...(transform === undefined ? {} : { transform }),
    ...(search.clientDiscard === "true" || search.clientDiscard === true
      ? { clientDiscard: true }
      : {}),
  }
}
