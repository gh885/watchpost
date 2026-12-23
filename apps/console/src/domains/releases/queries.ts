import { infiniteQueryOptions, queryOptions, skipToken, type QueryKey } from "@tanstack/react-query"
import {
  RELEASE_PAGE_DEFAULT,
  type IssueId,
  type IssueStatus,
  type ProjectId,
  type ReleaseStatus,
} from "@watchpost/contract"
import { Option, type Effect } from "effect"

import { issueQueries } from "#/domains/issues/queries.ts"
import { runApi, type ApiClient } from "#/shared/api/client.ts"
import { compact } from "#/shared/lib/object.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { hasId, initialCursor, projectScope } from "#/shared/query/queries.ts"

const releaseTargetQuery = <A, E, T extends string = string>(
  queryKey: QueryKey,
  projectId: ProjectId | undefined,
  target: T | undefined,
  operation: (api: ApiClient["Service"], projectId: ProjectId, target: T) => Effect.Effect<A, E>,
) =>
  queryOptions({
    queryKey,
    queryFn:
      hasId(projectId) && hasId(target)
        ? ({ signal }) => runApi((api) => operation(api, projectId, target), signal)
        : skipToken,
  })

export const releaseQueries = {
  all: (projectId?: ProjectId) => [...projectScope(projectId), "releases"] as const,
  lists: (projectId?: ProjectId) => [...releaseQueries.all(projectId), "list"] as const,
  list: (projectId: ProjectId, query?: string) =>
    infiniteQueryOptions({
      queryKey: [...releaseQueries.lists(projectId), { query }] as const,
      initialPageParam: initialCursor,
      queryFn: ({ pageParam, signal }) =>
        runApi(
          (api) =>
            api.releases.listReleases({
              params: { projectId },
              query: compact({
                query: query === undefined || query === "" ? undefined : query,
                cursor: pageParam,
                limit: RELEASE_PAGE_DEFAULT,
              }),
            }),
          signal,
        ),
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    }),
  details: (projectId?: ProjectId) => [...releaseQueries.all(projectId), "detail"] as const,
  detailScope: (projectId?: ProjectId, version?: string) =>
    [...releaseQueries.details(projectId), version] as const,
  detail: (projectId: ProjectId, version: string) =>
    queryOptions({
      queryKey: [...releaseQueries.detailScope(projectId, version), "info"] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.releases.getRelease({
              params: { projectId, version },
            }),
          signal,
        ),
    }),
  commits: (projectId?: ProjectId, version?: string) =>
    releaseTargetQuery(
      [...releaseQueries.detailScope(projectId, version), "commits"] as const,
      projectId,
      version,
      (api, resolvedProjectId, resolvedVersion) =>
        api.releases.listReleaseCommits({
          params: { projectId: resolvedProjectId, version: resolvedVersion },
        }),
    ),
  files: (projectId?: ProjectId, version?: string) =>
    releaseTargetQuery(
      [...releaseQueries.detailScope(projectId, version), "files"] as const,
      projectId,
      version,
      (api, resolvedProjectId, resolvedVersion) =>
        api.releases.listReleaseFiles({
          params: { projectId: resolvedProjectId, version: resolvedVersion },
        }),
    ),
  deploys: (projectId?: ProjectId, version?: string) =>
    releaseTargetQuery(
      [...releaseQueries.detailScope(projectId, version), "deploys"] as const,
      projectId,
      version,
      (api, resolvedProjectId, resolvedVersion) =>
        api.releases.listReleaseDeploys({
          params: { projectId: resolvedProjectId, version: resolvedVersion },
        }),
    ),
  issues: (projectId?: ProjectId, version?: string, status?: IssueStatus) =>
    releaseTargetQuery(
      [...releaseQueries.detailScope(projectId, version), "issues", { status }] as const,
      projectId,
      version,
      (api, resolvedProjectId, resolvedVersion) =>
        api.issues.listIssues({
          params: { projectId: resolvedProjectId },
          query: compact({ release: resolvedVersion, status, limit: RELEASE_PAGE_DEFAULT }),
        }),
    ),
  forIssue: (projectId?: ProjectId, issueId?: IssueId) =>
    releaseTargetQuery(
      [...issueQueries.detailScope(projectId, issueId), "releases"] as const,
      projectId,
      issueId,
      (api, resolvedProjectId, resolvedIssueId) =>
        api.releases.listIssueReleases({
          params: { projectId: resolvedProjectId, issueId: resolvedIssueId },
        }),
    ),
}

export const useUpdateReleaseStatus = (version: string) =>
  useInvalidatingMutation(
    ({ projectId, status }: { readonly projectId: ProjectId; readonly status: ReleaseStatus }) =>
      runApi((api) =>
        api.releases.updateRelease({
          params: { projectId, version },
          payload: { status },
        }),
      ),
    (_, { projectId }) => [
      releaseQueries.detailScope(projectId, version),
      releaseQueries.lists(projectId),
    ],
  )
