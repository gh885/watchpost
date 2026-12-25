import { queryOptions } from "@tanstack/react-query"
import type { OrganizationId, ProjectId } from "@watchpost/contract"
import { DateTime } from "effect"

import { runApi } from "#/shared/api/client.ts"
import { organizationScope, projectScope } from "#/shared/query/queries.ts"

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
  organization: (
    range: UsageRange,
    groupBy: readonly ("outcome" | "reason" | "project" | "category")[],
    organizationId: OrganizationId,
    category: UsageCategory,
  ) =>
    queryOptions({
      queryKey: [
        ...organizationScope(organizationId),
        "usage",
        { range, groupBy, category },
      ] as const,
      queryFn: ({ signal }) => {
        const end = Math.floor(DateTime.toEpochMillis(DateTime.nowUnsafe()) / 1000)
        const [seconds, intervalSeconds] = RANGE_SECONDS[range]
        return runApi(
          (api) =>
            api.usage.getOrganizationUsage({
              params: { organizationId },
              query: {
                start: end - seconds,
                end,
                intervalSeconds,
                groupBy: [...groupBy],
                category: [category],
              },
            }),
          signal,
        )
      },
    }),
  project: (projectId: ProjectId, category: UsageCategory) =>
    queryOptions({
      queryKey: [...projectScope(projectId), "usage", category] as const,
      queryFn: ({ signal }) => {
        const end = Math.floor(DateTime.toEpochMillis(DateTime.nowUnsafe()) / 1000)
        return runApi(
          (api) =>
            api.usage.getUsage({
              params: { projectId },
              query: { start: end - DAY_SECONDS, end, category },
            }),
          signal,
        )
      },
    }),
}
