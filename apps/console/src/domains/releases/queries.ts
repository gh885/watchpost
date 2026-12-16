import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import type { Cursor, ProjectId, ReleaseStatus } from "@watchpost/contract"
import { type Effect, Option } from "effect"

import { type ApiClient, type IssueStatus, callApi } from "#/shared/api/client.ts"
import { decodeIssueId, decodeProjectId } from "#/shared/api/ids.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"

const PAGE_SIZE = 25

const useReleaseQuery = <A, E>(
  queryKey: readonly unknown[],
  projectId: string | undefined,
  target: string | undefined,
  operation: (api: ApiClient, projectId: ProjectId, target: string) => Effect.Effect<A, E>,
) =>
  useQuery({
    queryKey,
    enabled: projectId !== undefined && target !== undefined,
    queryFn: ({ signal }) =>
      callApi((api) => operation(api, decodeProjectId(projectId ?? ""), target ?? ""), signal),
  })

export const useReleases = (projectId: string | undefined, query: string | undefined) =>
  useInfiniteQuery({
    queryKey: ["releases", projectId ?? "", query ?? ""],
    enabled: projectId !== undefined,
    initialPageParam: undefined as Cursor | undefined,
    queryFn: ({ pageParam, signal }) =>
      callApi(
        (api) =>
          api.releases.listReleases({
            params: { projectId: decodeProjectId(projectId ?? "") },
            query: {
              ...(query !== undefined && query !== "" ? { query } : {}),
              ...(pageParam === undefined ? {} : { cursor: pageParam }),
              limit: PAGE_SIZE,
            },
          }),
        signal,
      ),
    getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
  })

export const useRelease = (projectId: string | undefined, version: string | undefined) =>
  useReleaseQuery(
    ["release", projectId ?? "", version ?? ""],
    projectId,
    version,
    (api, resolvedProjectId, resolvedVersion) =>
      api.releases.getRelease({
        params: { projectId: resolvedProjectId, version: resolvedVersion },
      }),
  )

export const useReleaseCommits = (projectId: string | undefined, version: string | undefined) =>
  useReleaseQuery(
    ["release-commits", projectId ?? "", version ?? ""],
    projectId,
    version,
    (api, resolvedProjectId, resolvedVersion) =>
      api.releases.listReleaseCommits({
        params: { projectId: resolvedProjectId, version: resolvedVersion },
      }),
  )

export const useReleaseFiles = (projectId: string | undefined, version: string | undefined) =>
  useReleaseQuery(
    ["release-files", projectId ?? "", version ?? ""],
    projectId,
    version,
    (api, resolvedProjectId, resolvedVersion) =>
      api.releases.listReleaseFiles({
        params: { projectId: resolvedProjectId, version: resolvedVersion },
      }),
  )

export const useReleaseDeploys = (projectId: string | undefined, version: string | undefined) =>
  useReleaseQuery(
    ["release-deploys", projectId ?? "", version ?? ""],
    projectId,
    version,
    (api, resolvedProjectId, resolvedVersion) =>
      api.releases.listReleaseDeploys({
        params: { projectId: resolvedProjectId, version: resolvedVersion },
      }),
  )

export const useReleaseIssues = (
  projectId: string | undefined,
  version: string | undefined,
  status: IssueStatus | undefined,
) =>
  useReleaseQuery(
    ["release-issues", projectId ?? "", version ?? "", status ?? "all"],
    projectId,
    version,
    (api, resolvedProjectId, resolvedVersion) =>
      api.issues.listIssues({
        params: { projectId: resolvedProjectId },
        query: {
          release: resolvedVersion,
          ...(status === undefined ? {} : { status }),
          limit: PAGE_SIZE,
        },
      }),
  )

export const useUpdateReleaseStatus = (projectId: string | undefined, version: string) =>
  useInvalidatingMutation(
    (status: ReleaseStatus) =>
      callApi((api) =>
        api.releases.updateRelease({
          params: { projectId: decodeProjectId(projectId ?? ""), version },
          payload: { status },
        }),
      ),
    () => [
      ["release", projectId ?? "", version],
      ["releases", projectId ?? ""],
    ],
  )

export const useIssueReleases = (projectId: string | undefined, issueId: string | undefined) =>
  useReleaseQuery(
    ["issue-releases", projectId ?? "", issueId ?? ""],
    projectId,
    issueId,
    (api, resolvedProjectId, resolvedIssueId) =>
      api.releases.listIssueReleases({
        params: { projectId: resolvedProjectId, issueId: decodeIssueId(resolvedIssueId) },
      }),
  )
