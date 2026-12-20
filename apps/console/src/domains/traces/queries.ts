import { queryOptions } from "@tanstack/react-query"

import { runApi } from "#/shared/api/client.ts"
import { decodeProjectId, decodeTraceId } from "#/shared/api/ids.ts"
import { projectScope } from "#/shared/query/queries.ts"

export const traceQueries = {
  all: (projectId?: string) => [...projectScope(projectId), "traces"] as const,
  detail: (projectId: string, traceId: string) =>
    queryOptions({
      queryKey: [...traceQueries.all(projectId), traceId] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.traces.getTrace({
              params: {
                projectId: decodeProjectId(projectId),
                traceId: decodeTraceId(traceId),
              },
            }),
          signal,
        ),
    }),
}
