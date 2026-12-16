import { useQuery } from "@tanstack/react-query"

import { callApi } from "#/shared/api/client.ts"
import { decodeOrganizationId } from "#/shared/api/ids.ts"

export type UsageRange = "24h" | "7d" | "30d"
export const USAGE_RANGES: readonly UsageRange[] = ["24h", "7d", "30d"]

const RANGE_SECONDS: Record<UsageRange, readonly [seconds: number, interval: number]> = {
  "24h": [86_400, 3600],
  "7d": [7 * 86_400, 3600],
  "30d": [30 * 86_400, 4 * 3600],
}

export const useOrganizationUsage = (
  organizationId: string | undefined,
  range: UsageRange,
  groupBy: readonly ("outcome" | "reason" | "project")[],
) =>
  useQuery({
    queryKey: ["usage", organizationId, range, groupBy.join(",")],
    enabled: organizationId !== undefined,
    queryFn: ({ signal }) => {
      const end = Math.floor(Date.now() / 1000)
      const [seconds, intervalSeconds] = RANGE_SECONDS[range]
      return callApi(
        (api) =>
          api.usage.getOrganizationUsage({
            params: { organizationId: decodeOrganizationId(organizationId ?? "") },
            query: { start: end - seconds, end, intervalSeconds, groupBy: [...groupBy] },
          }),
        signal,
      )
    },
  })
