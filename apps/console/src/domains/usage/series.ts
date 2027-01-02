import {
  OUTCOME_VALUES,
  type Outcome,
  type ProjectId,
  type UsageBucket,
  type UsageGroup,
} from "@watchpost/contract"
import { Array, Option } from "effect"
import type { TFunction } from "i18next"

import type { UsageCategory } from "./queries.ts"

export const OUTCOME_KEYS = [
  "accepted",
  "filtered",
  "rateLimited",
  "invalid",
  "clientDiscard",
] as const
export const SUMMARY_KEYS = ["total", "accepted", "filtered", "rateLimited", "invalid"] as const

export type UsageSummaryKey = (typeof SUMMARY_KEYS)[number]

export type UsageOutcomeKey = (typeof OUTCOME_KEYS)[number]
export type UsageOutcomeSeries = Readonly<Record<UsageOutcomeKey, readonly number[]>>
export type UsageTotals = Readonly<Record<UsageOutcomeKey | "total", number>>

const fromOutcomeKeys = <T>(build: (key: UsageOutcomeKey) => T): Record<UsageOutcomeKey, T> => ({
  accepted: build("accepted"),
  filtered: build("filtered"),
  rateLimited: build("rateLimited"),
  invalid: build("invalid"),
  clientDiscard: build("clientDiscard"),
})

type SettingsLabel = (t: TFunction<"settings">) => string

const outcomeLabels: Readonly<Record<UsageOutcomeKey | "total", SettingsLabel>> = {
  total: (t: TFunction<"settings">) => t("usage.outcome.total"),
  accepted: (t: TFunction<"settings">) => t("usage.outcome.accepted"),
  filtered: (t: TFunction<"settings">) => t("usage.outcome.filtered"),
  rateLimited: (t: TFunction<"settings">) => t("usage.outcome.rateLimited"),
  invalid: (t: TFunction<"settings">) => t("usage.outcome.invalid"),
  clientDiscard: (t: TFunction<"settings">) => t("usage.outcome.clientDiscard"),
}

export const outcomeLabel = (t: TFunction<"settings">, key: UsageOutcomeKey | "total"): string =>
  outcomeLabels[key](t)

export const categoryLabel = (t: TFunction<"settings">, category: UsageCategory): string =>
  category === "transaction" ? t("usage.category.transaction") : t("usage.category.error")

type SummaryLabel = (t: TFunction<"settings">, category: string) => string

const summaryLabels: Readonly<Record<UsageSummaryKey, SummaryLabel>> = {
  total: (t: TFunction<"settings">, category: string) => t("usage.cards.total", { category }),
  accepted: (t: TFunction<"settings">, category: string) => t("usage.cards.accepted", { category }),
  filtered: (t: TFunction<"settings">, category: string) => t("usage.cards.filtered", { category }),
  rateLimited: (t: TFunction<"settings">, category: string) =>
    t("usage.cards.rateLimited", { category }),
  invalid: (t: TFunction<"settings">, category: string) => t("usage.cards.invalid", { category }),
}

export const summaryLabel = (
  t: TFunction<"settings">,
  category: UsageCategory,
  key: UsageSummaryKey,
): string => summaryLabels[key](t, categoryLabel(t, category))

export type ProjectUsageRow = {
  readonly projectId: ProjectId
  readonly totals: UsageTotals
}

const outcomeKey: Readonly<Record<Outcome, UsageOutcomeKey>> = {
  accepted: "accepted",
  filtered: "filtered",
  rate_limited: "rateLimited",
  abuse: "rateLimited",
  invalid: "invalid",
  client_discard: "clientDiscard",
}

export function collectSeries(
  groups: readonly UsageGroup[],
  intervalCount: number,
): UsageOutcomeSeries {
  const series = fromOutcomeKeys(() => Array.makeBy(intervalCount, () => 0))
  for (const group of groups) {
    if (Option.isNone(group.outcome)) continue
    const buckets = series[outcomeKey[group.outcome.value]]
    group.series.forEach((value, index) => {
      if (value !== 0) buckets[index] = (buckets[index] ?? 0) + value
    })
  }
  return series
}

export function collectTotals(groups: readonly UsageGroup[]): UsageTotals {
  const totals = fromOutcomeKeys(() => 0)
  for (const group of groups) {
    if (Option.isSome(group.outcome)) totals[outcomeKey[group.outcome.value]] += group.totals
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
  const parsed = groups.flatMap((group) =>
    Option.match(group.projectId, {
      onNone: () => [],
      onSome: (projectId) => [{ projectId, group }],
    }),
  )
  const grouped = Map.groupBy(parsed, (entry) => entry.projectId)
  return [...grouped]
    .map(([projectId, entries]) => ({
      projectId,
      totals: collectTotals(entries.map((entry) => entry.group)),
    }))
    .toSorted((left, right) => right.totals.total - left.totals.total)
}

export type ProjectUsagePoint = {
  readonly interval: number
  readonly values: Readonly<Record<UsageOutcomeKey, number>>
}

export function collectProjectUsage(buckets: readonly UsageBucket[]) {
  const totals = fromOutcomeKeys(() => 0)
  const points = buckets.map((bucket): ProjectUsagePoint => {
    const values = fromOutcomeKeys(() => 0)
    for (const outcome of OUTCOME_VALUES) {
      const key = outcomeKey[outcome]
      values[key] += bucket[outcome]
      totals[key] += bucket[outcome]
    }
    return { interval: bucket.start, values }
  })
  return { points, totals }
}
