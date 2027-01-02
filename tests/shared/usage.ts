import type { UsageBucket } from "@watchpost/contract"
import { Option } from "effect"

export type ProjectUsageTotals = {
  readonly accepted: number
  readonly rateLimited: number
  readonly invalid: number
  readonly clientDiscard: number
}

export const sumUsageBuckets = (buckets: readonly UsageBucket[]): ProjectUsageTotals =>
  buckets.reduce<ProjectUsageTotals>(
    (acc, bucket) => ({
      accepted: acc.accepted + bucket.accepted,
      rateLimited: acc.rateLimited + bucket.rate_limited,
      invalid: acc.invalid + bucket.invalid,
      clientDiscard: acc.clientDiscard + bucket.client_discard,
    }),
    { accepted: 0, rateLimited: 0, invalid: 0, clientDiscard: 0 },
  )

export const usageTotalsByOutcome = <O extends string, T>(
  groups: readonly {
    readonly outcome: Option.Option<O>
    readonly totals: T
  }[],
): ReadonlyMap<O, T> =>
  new Map(
    groups.flatMap((group) =>
      Option.isSome(group.outcome) ? [[group.outcome.value, group.totals] as const] : [],
    ),
  )
