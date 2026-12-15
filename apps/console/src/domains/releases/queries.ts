import {
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import {
  type Cursor,
  IssueIdSchema,
  ProjectIdSchema,
  type ReleaseStatus,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

import { type IssueStatus, callApi } from "#/shared/api/client.ts"

const decodeProjectId = Schema.decodeUnknownSync(ProjectIdSchema)
const decodeIssueId = Schema.decodeUnknownSync(IssueIdSchema)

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

export function useUpdateReleaseStatus(projectId: string | undefined, version: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (status: ReleaseStatus) =>
      callApi((api) =>
        api.releases.updateRelease({
          params: { projectId: decodeProjectId(projectId ?? ""), version },
          payload: { status },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["release", projectId ?? "", version] })
      await queryClient.invalidateQueries({ queryKey: ["releases", projectId ?? ""] })
    },
  })
}

export function useReleaseCommits(projectId: string | undefined, version: string | undefined) {
  return useQuery(
    queryOptions({
      queryKey: ["release-commits", projectId ?? "", version ?? ""],
      enabled: projectId !== undefined && version !== undefined,
      queryFn: ({ signal }) =>
        callApi(
          (api) =>
            api.releases.listReleaseCommits({
              params: { projectId: decodeProjectId(projectId ?? ""), version: version ?? "" },
            }),
          signal,
        ),
    }),
  )
}

export function useReleaseFiles(projectId: string | undefined, version: string | undefined) {
  return useQuery(
    queryOptions({
      queryKey: ["release-files", projectId ?? "", version ?? ""],
      enabled: projectId !== undefined && version !== undefined,
      queryFn: ({ signal }) =>
        callApi(
          (api) =>
            api.releases.listReleaseFiles({
              params: { projectId: decodeProjectId(projectId ?? ""), version: version ?? "" },
            }),
          signal,
        ),
    }),
  )
}

export function useReleaseDeploys(projectId: string | undefined, version: string | undefined) {
  return useQuery(
    queryOptions({
      queryKey: ["release-deploys", projectId ?? "", version ?? ""],
      enabled: projectId !== undefined && version !== undefined,
      queryFn: ({ signal }) =>
        callApi(
          (api) =>
            api.releases.listReleaseDeploys({
              params: { projectId: decodeProjectId(projectId ?? ""), version: version ?? "" },
            }),
          signal,
        ),
    }),
  )
}

export function useIssueReleases(projectId: string | undefined, issueId: string | undefined) {
  return useQuery(
    queryOptions({
      queryKey: ["issue-releases", projectId ?? "", issueId ?? ""],
      enabled: projectId !== undefined && issueId !== undefined,
      queryFn: ({ signal }) =>
        callApi(
          (api) =>
            api.releases.listIssueReleases({
              params: {
                projectId: decodeProjectId(projectId ?? ""),
                issueId: decodeIssueId(issueId ?? ""),
              },
            }),
          signal,
        ),
    }),
  )
}
