import { Option } from "effect"
import type { TFunction } from "i18next"

export const OUTCOME_KEYS = [
  "accepted",
  "filtered",
  "rateLimited",
  "invalid",
  "clientDiscard",
] as const
export const SUMMARY_KEYS = [
  "total",
  "accepted",
  "rateLimited",
  "invalid",
  "clientDiscard",
] as const

export type UsageOutcomeKey = (typeof OUTCOME_KEYS)[number]
export type UsageGroup = {
  readonly outcome: Option.Option<string>
  readonly reason: Option.Option<string>
  readonly projectId: Option.Option<string>
  readonly series: readonly number[]
  readonly totals: number
}
export type UsageOutcomeSeries = Readonly<Record<UsageOutcomeKey, readonly number[]>>
export type UsageTotals = Readonly<Record<UsageOutcomeKey | "total", number>>

export const fromOutcomeKeys = <T>(
  build: (key: UsageOutcomeKey) => T,
): Record<UsageOutcomeKey, T> => ({
  accepted: build("accepted"),
  filtered: build("filtered"),
  rateLimited: build("rateLimited"),
  invalid: build("invalid"),
  clientDiscard: build("clientDiscard"),
})

export const outcomeLabels = (
  t: TFunction<"settings">,
): Record<UsageOutcomeKey | "total", string> => ({
  total: t("usage.outcome.total"),
  accepted: t("usage.outcome.accepted"),
  filtered: t("usage.outcome.filtered"),
  rateLimited: t("usage.outcome.rateLimited"),
  invalid: t("usage.outcome.invalid"),
  clientDiscard: t("usage.outcome.clientDiscard"),
})

export type ProjectUsageRow = {
  readonly projectId: string
  readonly totals: UsageTotals
}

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

export function collectSeries(
  groups: readonly UsageGroup[],
  intervalCount: number,
): UsageOutcomeSeries {
  const series = fromOutcomeKeys(() => Array.from<number>({ length: intervalCount }).fill(0))
  for (const group of groups) {
    if (Option.isNone(group.outcome)) continue
    const buckets = series[bucketOf(group.outcome.value)]
    group.series.forEach((value, index) => {
      if (value !== 0) buckets[index] = (buckets[index] ?? 0) + value
    })
  }
  return series
}

export function collectTotals(groups: readonly UsageGroup[]): UsageTotals {
  const totals = fromOutcomeKeys(() => 0)
  for (const group of groups) {
    if (Option.isSome(group.outcome)) totals[bucketOf(group.outcome.value)] += group.totals
  }
  return {
    ...totals,
    total: totals.accepted + totals.filtered + totals.rateLimited + totals.invalid,
  }
}

export const accumulateAll = (series: UsageOutcomeSeries): UsageOutcomeSeries =>
  fromOutcomeKeys((key) => {
    let running = 0
    return series[key].map((value) => (running += value))
  })

export function collectProjectRows(groups: readonly UsageGroup[]): readonly ProjectUsageRow[] {
  const rows = new Map<string, UsageGroup[]>()
  for (const group of groups) {
    if (Option.isNone(group.projectId)) continue
    const current = rows.get(group.projectId.value) ?? []
    current.push(group)
    rows.set(group.projectId.value, current)
  }
  return [...rows.entries()]
    .map(([projectId, list]) => ({ projectId, totals: collectTotals(list) }))
    .toSorted((left, right) => right.totals.total - left.totals.total)
}
