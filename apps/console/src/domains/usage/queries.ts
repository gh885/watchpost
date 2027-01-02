import type { OrganizationId, ProjectId } from "@watchpost/contract"
import { DateTime } from "effect"

import { apiQuery, organizationScope, projectScope } from "#/shared/query/queries.ts"

export const USAGE_RANGES = ["24h", "7d", "30d"] as const
export type UsageRange = (typeof USAGE_RANGES)[number]

export const USAGE_CATEGORIES = ["error", "transaction"] as const
export type UsageCategory = (typeof USAGE_CATEGORIES)[number]

const RANGE_SECONDS: Record<UsageRange, readonly [seconds: number, interval: number]> = {
  "24h": [86_400, 3600],
  "7d": [7 * 86_400, 3600],
  "30d": [30 * 86_400, 4 * 3600],
}

const DAY_SECONDS = 86_400

export const usageQueries = {
  organization: (range: UsageRange, organizationId: OrganizationId, category: UsageCategory) =>
    apiQuery(
      [...organizationScope(organizationId), "usage", { range, category }] as const,
      (api) => {
        const end = Math.floor(DateTime.toEpochMillis(DateTime.nowUnsafe()) / 1000)
        const [seconds, intervalSeconds] = RANGE_SECONDS[range]
        return api.usage.getOrganizationUsage({
          params: { organizationId },
          query: {
            start: end - seconds,
            end,
            intervalSeconds,
            groupBy: ["project", "outcome"],
            category: [category],
          },
        })
      },
    ),
  project: (projectId: ProjectId, category: UsageCategory) =>
    apiQuery([...projectScope(projectId), "usage", category] as const, (api) => {
      const end = Math.floor(DateTime.toEpochMillis(DateTime.nowUnsafe()) / 1000)
      return api.usage.getUsage({
        params: { projectId },
        query: { start: end - DAY_SECONDS, end, category },
      })
    }),
}
