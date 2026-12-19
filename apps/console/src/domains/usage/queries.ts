import { queryOptions, skipToken, useQuery } from "@tanstack/react-query"
import { Effect } from "effect"

import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { ApiClient, apiRuntime } from "#/shared/api/client.ts"
import { decodeOrganizationId } from "#/shared/api/ids.ts"
import { hasId, organizationScope } from "#/shared/query/scopes.ts"

export type UsageRange = "24h" | "7d" | "30d"
export const USAGE_RANGES: readonly UsageRange[] = ["24h", "7d", "30d"]

const RANGE_SECONDS: Record<UsageRange, readonly [seconds: number, interval: number]> = {
  "24h": [86_400, 3600],
  "7d": [7 * 86_400, 3600],
  "30d": [30 * 86_400, 4 * 3600],
}

export const usageQueries = {
  organization: (
    range: UsageRange,
    groupBy: readonly ("outcome" | "reason" | "project")[],
    organizationId?: string,
  ) =>
    queryOptions({
      queryKey: [...organizationScope(organizationId), "usage", { range, groupBy }] as const,
      queryFn: hasId(organizationId)
        ? ({ signal }) => {
            const end = Math.floor(Date.now() / 1000)
            const [seconds, intervalSeconds] = RANGE_SECONDS[range]
            return apiRuntime.runPromise(
              Effect.flatMap(ApiClient, (api) =>
                api.usage.getOrganizationUsage({
                  params: { organizationId: decodeOrganizationId(organizationId) },
                  query: { start: end - seconds, end, intervalSeconds, groupBy: [...groupBy] },
                }),
              ),
              { signal },
            )
          }
        : skipToken,
    }),
}

export const useOrganizationUsage = (
  range: UsageRange,
  groupBy: readonly ("outcome" | "reason" | "project")[],
) => {
  const { organizationId } = useActiveOrganization()
  return useQuery(usageQueries.organization(range, groupBy, organizationId))
}
