import {
  infiniteQueryOptions,
  queryOptions,
  skipToken,
  useQuery,
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
  type QueryKey,
} from "@tanstack/react-query"
import type { Cursor, IssueStatus, ProjectId, ReleaseStatus } from "@watchpost/contract"
import { Effect, Option } from "effect"

import { issueQueries } from "#/domains/issues/queries.ts"
import { ApiClient, apiRuntime } from "#/shared/api/client.ts"
import { decodeIssueId, decodeProjectId } from "#/shared/api/ids.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { hasId, projectScope } from "#/shared/query/scopes.ts"

const PAGE_SIZE = 25

const releaseTargetQuery = <A, E>(
  queryKey: QueryKey,
  projectId: string | undefined,
  target: string | undefined,
  operation: (
    api: ApiClient["Service"],
    projectId: ProjectId,
    target: string,
  ) => Effect.Effect<A, E>,
) =>
  queryOptions({
    queryKey,
    queryFn:
      hasId(projectId) && hasId(target)
        ? ({ signal }) =>
            apiRuntime.runPromise(
              Effect.flatMap(ApiClient, (api) =>
                operation(api, decodeProjectId(projectId), target),
              ),
              { signal },
            )
        : skipToken,
  })

export const releaseQueries = {
  all: (projectId?: string) => [...projectScope(projectId), "releases"] as const,
  lists: (projectId?: string) => [...releaseQueries.all(projectId), "list"] as const,
  list: (projectId: string, query?: string) =>
    infiniteQueryOptions({
      queryKey: [...releaseQueries.lists(projectId), { query }] as const,
      initialPageParam: undefined as Cursor | undefined,
      queryFn: ({ pageParam, signal }) =>
        apiRuntime.runPromise(
          Effect.flatMap(ApiClient, (api) =>
            api.releases.listReleases({
              params: { projectId: decodeProjectId(projectId) },
              query: {
                ...(query !== undefined && query !== "" ? { query } : {}),
                ...(pageParam === undefined ? {} : { cursor: pageParam }),
                limit: PAGE_SIZE,
              },
            }),
          ),
          { signal },
        ),
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    }),
  details: (projectId?: string) => [...releaseQueries.all(projectId), "detail"] as const,
  detailScope: (projectId?: string, version?: string) =>
    [...releaseQueries.details(projectId), version] as const,
  detail: (projectId: string, version: string) =>
    queryOptions({
      queryKey: [...releaseQueries.detailScope(projectId, version), "info"] as const,
      queryFn: ({ signal }) =>
        apiRuntime.runPromise(
          Effect.flatMap(ApiClient, (api) =>
            api.releases.getRelease({
              params: { projectId: decodeProjectId(projectId), version },
            }),
          ),
          { signal },
        ),
    }),
  commits: (projectId?: string, version?: string) =>
    releaseTargetQuery(
      [...releaseQueries.detailScope(projectId, version), "commits"] as const,
      projectId,
      version,
      (api, resolvedProjectId, resolvedVersion) =>
        api.releases.listReleaseCommits({
          params: { projectId: resolvedProjectId, version: resolvedVersion },
        }),
    ),
  files: (projectId?: string, version?: string) =>
    releaseTargetQuery(
      [...releaseQueries.detailScope(projectId, version), "files"] as const,
      projectId,
      version,
      (api, resolvedProjectId, resolvedVersion) =>
        api.releases.listReleaseFiles({
          params: { projectId: resolvedProjectId, version: resolvedVersion },
        }),
    ),
  deploys: (projectId?: string, version?: string) =>
    releaseTargetQuery(
      [...releaseQueries.detailScope(projectId, version), "deploys"] as const,
      projectId,
      version,
      (api, resolvedProjectId, resolvedVersion) =>
        api.releases.listReleaseDeploys({
          params: { projectId: resolvedProjectId, version: resolvedVersion },
        }),
    ),
  issues: (projectId?: string, version?: string, status?: IssueStatus) =>
    releaseTargetQuery(
      [...releaseQueries.detailScope(projectId, version), "issues", { status }] as const,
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
    ),
  forIssue: (projectId?: string, issueId?: string) =>
    releaseTargetQuery(
      [...issueQueries.detailScope(projectId, issueId), "releases"] as const,
      projectId,
      issueId,
      (api, resolvedProjectId, resolvedIssueId) =>
        api.releases.listIssueReleases({
          params: { projectId: resolvedProjectId, issueId: decodeIssueId(resolvedIssueId) },
        }),
    ),
}

export const useReleases = (projectId: string, query?: string) =>
  useSuspenseInfiniteQuery(releaseQueries.list(projectId, query))

export const useRelease = (projectId: string, version: string) =>
  useSuspenseQuery(releaseQueries.detail(projectId, version))

export const useReleaseCommits = (projectId?: string, version?: string) =>
  useQuery(releaseQueries.commits(projectId, version))

export const useReleaseFiles = (projectId?: string, version?: string) =>
  useQuery(releaseQueries.files(projectId, version))

export const useReleaseDeploys = (projectId?: string, version?: string) =>
  useQuery(releaseQueries.deploys(projectId, version))

export const useReleaseIssues = (projectId?: string, version?: string, status?: IssueStatus) =>
  useQuery(releaseQueries.issues(projectId, version, status))

export const useIssueReleases = (projectId?: string, issueId?: string) =>
  useQuery(releaseQueries.forIssue(projectId, issueId))

export const useUpdateReleaseStatus = (version: string) =>
  useInvalidatingMutation(
    ({ projectId, status }: { readonly projectId: string; readonly status: ReleaseStatus }) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.releases.updateRelease({
            params: { projectId: decodeProjectId(projectId), version },
            payload: { status },
          }),
        ),
      ),
    (_, { projectId }) => [
      releaseQueries.detailScope(projectId, version),
      releaseQueries.lists(projectId),
    ],
  )
