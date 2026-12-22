import type { ProjectId, UsageBucket } from "@watchpost/contract"
import { Array, Option } from "effect"
import type { TFunction } from "i18next"

import { parseProjectId } from "#/shared/api/ids.ts"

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
export type UsageGroup = {
  readonly outcome: Option.Option<string>
  readonly reason: Option.Option<string>
  readonly projectId: Option.Option<string>
  readonly series: readonly number[]
  readonly totals: number
}
export type UsageOutcomeSeries = Readonly<Record<UsageOutcomeKey, readonly number[]>>
export type UsageTotals = Readonly<Record<UsageOutcomeKey | "total", number>>

const fromOutcomeKeys = <T>(build: (key: UsageOutcomeKey) => T): Record<UsageOutcomeKey, T> => ({
  accepted: build("accepted"),
  filtered: build("filtered"),
  rateLimited: build("rateLimited"),
  invalid: build("invalid"),
  clientDiscard: build("clientDiscard"),
})

export const outcomeLabel = (t: TFunction<"settings">, key: UsageOutcomeKey | "total"): string => {
  switch (key) {
    case "total":
      return t("usage.outcome.total")
    case "accepted":
      return t("usage.outcome.accepted")
    case "filtered":
      return t("usage.outcome.filtered")
    case "rateLimited":
      return t("usage.outcome.rateLimited")
    case "invalid":
      return t("usage.outcome.invalid")
    case "clientDiscard":
      return t("usage.outcome.clientDiscard")
    default:
      return key satisfies never
  }
}

export const categoryLabel = (t: TFunction<"settings">, category: UsageCategory): string =>
  category === "transaction" ? t("usage.category.transaction") : t("usage.category.error")

export const summaryLabel = (
  t: TFunction<"settings">,
  category: UsageCategory,
  key: UsageSummaryKey,
): string => {
  const name = categoryLabel(t, category)
  switch (key) {
    case "total":
      return t("usage.cards.total", { category: name })
    case "accepted":
      return t("usage.cards.accepted", { category: name })
    case "filtered":
      return t("usage.cards.filtered", { category: name })
    case "rateLimited":
      return t("usage.cards.rateLimited", { category: name })
    case "invalid":
      return t("usage.cards.invalid", { category: name })
    default:
      return key satisfies never
  }
}

export type ProjectUsageRow = {
  readonly projectId: ProjectId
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
  const series = fromOutcomeKeys(() => Array.makeBy(intervalCount, () => 0))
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
  const parsed = groups.flatMap((group) =>
    Option.match(group.projectId, {
      onNone: () => [],
      onSome: (raw) => {
        const projectId = parseProjectId(raw)
        return projectId === false ? [] : [{ projectId, group }]
      },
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

export type ProjectBucketTotals = {
  readonly accepted: number
  readonly rateLimited: number
  readonly invalid: number
  readonly clientDiscard: number
}

export function collectBucketTotals(buckets: readonly UsageBucket[]): ProjectBucketTotals {
  return buckets.reduce<ProjectBucketTotals>(
    (sum, bucket) => ({
      accepted: sum.accepted + bucket.accepted,
      rateLimited: sum.rateLimited + bucket.rate_limited,
      invalid: sum.invalid + bucket.invalid,
      clientDiscard: sum.clientDiscard + bucket.client_discard,
    }),
    { accepted: 0, rateLimited: 0, invalid: 0, clientDiscard: 0 },
  )
}
