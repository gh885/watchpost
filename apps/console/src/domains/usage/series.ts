import { Option } from "effect"

export type UsageGroup = {
  readonly outcome: Option.Option<string>
  readonly reason: Option.Option<string>
  readonly projectId: Option.Option<string>
  readonly series: readonly number[]
  readonly totals: number
}

export type UsageOutcomeSeries = {
  readonly accepted: readonly number[]
  readonly filtered: readonly number[]
  readonly rateLimited: readonly number[]
  readonly invalid: readonly number[]
  readonly clientDiscard: readonly number[]
}

export type UsageTotals = {
  readonly total: number
  readonly accepted: number
  readonly filtered: number
  readonly rateLimited: number
  readonly invalid: number
  readonly clientDiscard: number
}

export type UsageOutcomeKey = keyof UsageOutcomeSeries

const bucketOf = (outcome: string): UsageOutcomeKey => {
  switch (outcome) {
    case "accepted":
      return "accepted"
    case "filtered":
      return "filtered"
    case "invalid":
      return "invalid"
    case "client_discard":
      return "clientDiscard"
    default:
      return "rateLimited"
  }
}

const addTo = (
  series: Record<UsageOutcomeKey, number[]>,
  key: UsageOutcomeKey,
  interval: number,
  value: number,
) => {
  const buckets = series[key]
  buckets[interval] = (buckets[interval] ?? 0) + value
}

export function collectSeries(
  groups: readonly UsageGroup[],
  intervalCount: number,
): UsageOutcomeSeries {
  const series: Record<UsageOutcomeKey, number[]> = {
    accepted: Array.from<number>({ length: intervalCount }).fill(0),
    filtered: Array.from<number>({ length: intervalCount }).fill(0),
    rateLimited: Array.from<number>({ length: intervalCount }).fill(0),
    invalid: Array.from<number>({ length: intervalCount }).fill(0),
    clientDiscard: Array.from<number>({ length: intervalCount }).fill(0),
  }
  for (const group of groups) {
    if (Option.isNone(group.outcome)) continue
    const key = bucketOf(group.outcome.value)
    group.series.forEach((value, interval) => {
      if (value === 0) return
      addTo(series, key, interval, value)
    })
  }
  return series
}

export function collectTotals(groups: readonly UsageGroup[]): UsageTotals {
  const totals: Record<UsageOutcomeKey, number> = {
    accepted: 0,
    filtered: 0,
    rateLimited: 0,
    invalid: 0,
    clientDiscard: 0,
  }
  for (const group of groups) {
    if (Option.isNone(group.outcome)) continue
    totals[bucketOf(group.outcome.value)] += group.totals
  }
  return {
    ...totals,
    total: totals.accepted + totals.filtered + totals.rateLimited + totals.invalid,
  }
}

function accumulate(series: readonly number[]): readonly number[] {
  let running = 0
  return series.map((value) => {
    running += value
    return running
  })
}

export function accumulateAll(series: UsageOutcomeSeries): UsageOutcomeSeries {
  return {
    accepted: accumulate(series.accepted),
    filtered: accumulate(series.filtered),
    rateLimited: accumulate(series.rateLimited),
    invalid: accumulate(series.invalid),
    clientDiscard: accumulate(series.clientDiscard),
  }
}

export type ProjectUsageRow = {
  readonly projectId: string
  readonly totals: UsageTotals
}

export function collectProjectRows(groups: readonly UsageGroup[]): readonly ProjectUsageRow[] {
  const rows = new Map<string, UsageGroup[]>()
  for (const group of groups) {
    if (Option.isNone(group.projectId)) continue
    const current = rows.get(group.projectId.value) ?? []
    current.push(group)
    rows.set(group.projectId.value, current)
  }
  return [...rows.entries()]
    .map(([projectId, projectGroups]) => ({ projectId, totals: collectTotals(projectGroups) }))
    .toSorted((left, right) => right.totals.total - left.totals.total)
}
