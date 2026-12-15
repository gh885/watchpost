import { queryOptions, useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { type Cursor, ProjectIdSchema } from "@watchpost/contract"
import { Option, Schema } from "effect"

import { type IssueStatus, callApi } from "#/shared/api/client.ts"

const decodeProjectId = Schema.decodeUnknownSync(ProjectIdSchema)

const PAGE_SIZE = 25

export function useReleases(projectId: string | undefined, query: string | undefined) {
  return useInfiniteQuery({
    queryKey: ["releases", projectId ?? "", query ?? ""],
    enabled: projectId !== undefined,
    initialPageParam: undefined as Cursor | undefined,
    queryFn: ({ pageParam, signal }) =>
      callApi(
        (api) =>
          api.releases.listReleases({
            params: { projectId: decodeProjectId(projectId ?? "") },
            query: {
              ...(query === undefined || query === "" ? {} : { query }),
              ...(pageParam === undefined ? {} : { cursor: pageParam }),
              limit: PAGE_SIZE,
            },
          }),
        signal,
      ),
    getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
  })
}

export function useRelease(projectId: string | undefined, version: string | undefined) {
  return useQuery(
    queryOptions({
      queryKey: ["release", projectId ?? "", version ?? ""],
      enabled: projectId !== undefined && version !== undefined,
      queryFn: ({ signal }) =>
        callApi(
          (api) =>
            api.releases.getRelease({
              params: { projectId: decodeProjectId(projectId ?? ""), version: version ?? "" },
            }),
          signal,
        ),
    }),
  )
}

export function useReleaseIssues(
  projectId: string | undefined,
  version: string | undefined,
  status: IssueStatus | undefined,
) {
  return useQuery(
    queryOptions({
      queryKey: ["release-issues", projectId ?? "", version ?? "", status ?? "all"],
      enabled: projectId !== undefined && version !== undefined,
      queryFn: ({ signal }) =>
        callApi(
          (api) =>
            api.issues.listIssues({
              params: { projectId: decodeProjectId(projectId ?? "") },
              query: {
                release: version ?? "",
                ...(status === undefined ? {} : { status }),
                limit: PAGE_SIZE,
              },
            }),
          signal,
        ),
    }),
  )
}
