import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import type { Cursor } from "@watchpost/contract"
import { Option } from "effect"

import { callApi } from "#/shared/api/client.ts"
import { decodeProjectId } from "#/shared/api/ids.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"

export const useArtifactBundles = (projectId: string, query: string | undefined) =>
  useInfiniteQuery({
    queryKey: ["artifact-bundles", projectId, query ?? ""],
    initialPageParam: undefined as Cursor | undefined,
    queryFn: ({ pageParam, signal }) =>
      callApi(
        (api) =>
          api.artifacts.listArtifactBundles({
            params: { projectId: decodeProjectId(projectId) },
            query: {
              limit: 25,
              ...(query === undefined || query === "" ? {} : { query }),
              ...(pageParam === undefined ? {} : { cursor: pageParam }),
            },
          }),
        signal,
      ),
    getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
  })

export const useArtifactBundle = (projectId: string | undefined, bundleId: string | undefined) =>
  useQuery({
    queryKey: ["artifact-bundle", projectId, bundleId],
    enabled: projectId !== undefined && bundleId !== undefined,
    queryFn: ({ signal }) =>
      callApi(
        (api) =>
          api.artifacts.getArtifactBundle({
            params: { projectId: decodeProjectId(projectId ?? ""), bundleId: bundleId ?? "" },
          }),
        signal,
      ),
  })

export const useDeleteArtifactBundle = (projectId: string) =>
  useInvalidatingMutation(
    (bundleId: string) =>
      callApi((api) =>
        api.artifacts.deleteArtifactBundle({
          params: { projectId: decodeProjectId(projectId), bundleId },
        }),
      ),
    () => [["artifact-bundles", projectId]],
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
