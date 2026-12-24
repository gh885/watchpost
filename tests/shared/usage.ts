import type { UsageBucket } from "@watchpost/contract"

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
