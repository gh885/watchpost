import {
  infiniteQueryOptions,
  queryOptions,
  skipToken,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query"
import type { Cursor } from "@watchpost/contract"
import { Effect, Option } from "effect"

import { ApiClient, apiRuntime } from "#/shared/api/client.ts"
import { decodeProjectId } from "#/shared/api/ids.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { hasId, projectScope } from "#/shared/query/scopes.ts"

const artifactQueries = {
  all: (projectId?: string) => [...projectScope(projectId), "artifacts"] as const,
  lists: (projectId?: string) => [...artifactQueries.all(projectId), "list"] as const,
  list: (projectId?: string, query?: string) =>
    infiniteQueryOptions({
      queryKey: [...artifactQueries.lists(projectId), { query }] as const,
      initialPageParam: undefined as Cursor | undefined,
      queryFn: hasId(projectId)
        ? ({ pageParam, signal }) =>
            apiRuntime.runPromise(
              Effect.flatMap(ApiClient, (api) =>
                api.artifacts.listArtifactBundles({
                  params: { projectId: decodeProjectId(projectId) },
                  query: {
                    limit: 25,
                    ...(query === undefined || query === "" ? {} : { query }),
                    ...(pageParam === undefined ? {} : { cursor: pageParam }),
                  },
                }),
              ),
              { signal },
            )
        : skipToken,
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    }),
  details: (projectId?: string) => [...artifactQueries.all(projectId), "detail"] as const,
  detail: (projectId?: string, bundleId?: string) =>
    queryOptions({
      queryKey: [...artifactQueries.details(projectId), bundleId] as const,
      queryFn:
        hasId(projectId) && hasId(bundleId)
          ? ({ signal }) =>
              apiRuntime.runPromise(
                Effect.flatMap(ApiClient, (api) =>
                  api.artifacts.getArtifactBundle({
                    params: { projectId: decodeProjectId(projectId), bundleId },
                  }),
                ),
                { signal },
              )
          : skipToken,
    }),
}

export const useArtifactBundles = (projectId: string, query?: string) =>
  useInfiniteQuery(artifactQueries.list(projectId, query))

export const useArtifactBundle = (projectId?: string, bundleId?: string) =>
  useQuery(artifactQueries.detail(projectId, bundleId))

export const useDeleteArtifactBundle = (projectId: string) =>
  useInvalidatingMutation(
    (bundleId: string) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.artifacts.deleteArtifactBundle({
            params: { projectId: decodeProjectId(projectId), bundleId },
          }),
        ),
      ),
    () => [artifactQueries.all(projectId)],
  )

export const formatBytes = (bytes: number): string => {
  const units = ["B", "KiB", "MiB", "GiB"]
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`
}
