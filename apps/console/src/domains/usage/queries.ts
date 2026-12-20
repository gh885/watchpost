import { queryOptions } from "@tanstack/react-query"

import { runApi } from "#/shared/api/client.ts"
import { decodeOrganizationId } from "#/shared/api/ids.ts"
import { organizationScope } from "#/shared/query/queries.ts"

export const USAGE_RANGES = ["24h", "7d", "30d"] as const
export type UsageRange = (typeof USAGE_RANGES)[number]

const RANGE_SECONDS: Record<UsageRange, readonly [seconds: number, interval: number]> = {
  "24h": [86_400, 3600],
  "7d": [7 * 86_400, 3600],
  "30d": [30 * 86_400, 4 * 3600],
}

export const usageQueries = {
  organization: (
    range: UsageRange,
    groupBy: readonly ("outcome" | "reason" | "project")[],
    organizationId: string,
  ) =>
    queryOptions({
      queryKey: [...organizationScope(organizationId), "usage", { range, groupBy }] as const,
      queryFn: ({ signal }) => {
        const end = Math.floor(Date.now() / 1000)
        const [seconds, intervalSeconds] = RANGE_SECONDS[range]
        return runApi(
          (api) =>
            api.usage.getOrganizationUsage({
              params: { organizationId: decodeOrganizationId(organizationId) },
              query: { start: end - seconds, end, intervalSeconds, groupBy: [...groupBy] },
            }),
          signal,
        )
      },
    }),
}
