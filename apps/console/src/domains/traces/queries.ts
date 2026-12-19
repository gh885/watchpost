import { queryOptions, skipToken } from "@tanstack/react-query"
import { Effect } from "effect"

import { ApiClient, apiRuntime } from "#/shared/api/client.ts"
import { decodeProjectId, decodeTraceId } from "#/shared/api/ids.ts"
import { hasId, projectScope } from "#/shared/query/scopes.ts"

export const traceQueries = {
  all: (projectId?: string) => [...projectScope(projectId), "traces"] as const,
  detail: (projectId?: string, traceId?: string) =>
    queryOptions({
      queryKey: [...traceQueries.all(projectId), traceId] as const,
      queryFn:
        hasId(projectId) && hasId(traceId)
          ? ({ signal }) =>
              apiRuntime.runPromise(
                Effect.flatMap(ApiClient, (api) =>
                  api.traces.getTrace({
                    params: {
                      projectId: decodeProjectId(projectId),
                      traceId: decodeTraceId(traceId),
                    },
                  }),
                ),
                { signal },
              )
          : skipToken,
    }),
}
