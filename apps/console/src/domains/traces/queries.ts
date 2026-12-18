import { queryOptions } from "@tanstack/react-query"
import { Option } from "effect"

import { callApi } from "#/shared/api/client.ts"
import { decodeProjectId, decodeTraceId } from "#/shared/api/ids.ts"

export const traceQueryOptions = (
  userId: Option.Option<string>,
  projectId: string,
  traceId: string,
) =>
  queryOptions({
    queryKey: ["traces", Option.getOrUndefined(userId), projectId, traceId] as const,
    enabled: Boolean(projectId && traceId && Option.isSome(userId)),
    queryFn: ({ signal }) =>
      callApi(
        (api) =>
          api.traces.getTrace({
            params: {
              projectId: decodeProjectId(projectId),
              traceId: decodeTraceId(traceId),
            },
          }),
        signal,
      ),
  })
