import { queryOptions, useQuery } from "@tanstack/react-query"
import { OrganizationIdSchema } from "@watchpost/contract"
import { Schema } from "effect"

import { callApi } from "#/shared/api/client.ts"

export type UsageRange = "24h" | "7d" | "30d"

export const USAGE_RANGES: readonly UsageRange[] = ["24h", "7d", "30d"]

const USAGE_RANGE_SECONDS: Record<UsageRange, number> = {
  "24h": 24 * 3600,
  "7d": 7 * 24 * 3600,
  "30d": 30 * 24 * 3600,
}

const USAGE_RANGE_INTERVAL_SECONDS: Record<UsageRange, number> = {
  "24h": 3600,
  "7d": 3600,
  "30d": 4 * 3600,
}

export type UsageGroupBy = "outcome" | "reason" | "project"

const decodeOrganizationId = Schema.decodeSync(OrganizationIdSchema)

function organizationUsageQueryOptions(
  organizationId: string | undefined,
  range: UsageRange,
  groupBy: readonly UsageGroupBy[],
) {
  return queryOptions({
    queryKey: ["usage", organizationId, range, groupBy.join(",")],
    enabled: organizationId !== undefined,
    queryFn: ({ signal }) => {
      const end = Math.floor(Date.now() / 1000)
      return callApi(
        (api) =>
          api.usage.getOrganizationUsage({
            params: { organizationId: decodeOrganizationId(organizationId ?? "") },
            query: {
              start: end - USAGE_RANGE_SECONDS[range],
              end,
              intervalSeconds: USAGE_RANGE_INTERVAL_SECONDS[range],
              groupBy: [...groupBy],
            },
          }),
        signal,
      )
    },
  })
}

export function useOrganizationUsage(
  organizationId: string | undefined,
  range: UsageRange,
  groupBy: readonly UsageGroupBy[],
) {
  return useQuery(organizationUsageQueryOptions(organizationId, range, groupBy))
}
