import { infiniteQueryOptions, skipToken } from "@tanstack/react-query"
import type { OrganizationId } from "@watchpost/contract"
import { Option } from "effect"

import { runApi } from "#/shared/api/client.ts"
import { compact } from "#/shared/object.ts"
import { hasId, initialCursor, organizationScope } from "#/shared/query/queries.ts"

const PAGE_SIZE = 30

export const auditQueries = {
  all: (organizationId?: OrganizationId) =>
    [...organizationScope(organizationId), "audit-log"] as const,
  list: (organizationId?: OrganizationId) =>
    infiniteQueryOptions({
      queryKey: auditQueries.all(organizationId),
      initialPageParam: initialCursor,
      queryFn: hasId(organizationId)
        ? ({ pageParam, signal }) =>
            runApi(
              (api) =>
                api.audit.listAuditLog({
                  params: { organizationId },
                  query: compact({ limit: PAGE_SIZE, cursor: pageParam }),
                }),
              signal,
            )
        : skipToken,
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    }),
}
