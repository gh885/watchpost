import {
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { type Cursor, ProjectIdSchema } from "@watchpost/contract"
import { Option, Schema } from "effect"

import { callApi } from "#/shared/api/client.ts"

const decodeProjectId = Schema.decodeUnknownSync(ProjectIdSchema)

const PAGE_SIZE = 25

export function useArtifactBundles(projectId: string, query: string | undefined) {
  return useInfiniteQuery({
    queryKey: ["artifact-bundles", projectId, query ?? ""],
    initialPageParam: undefined as Cursor | undefined,
    queryFn: ({ pageParam, signal }) =>
      callApi(
        (api) =>
          api.artifacts.listArtifactBundles({
            params: { projectId: decodeProjectId(projectId) },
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

export function useArtifactBundle(projectId: string | undefined, bundleId: string | undefined) {
  return useQuery(
    queryOptions({
      queryKey: ["artifact-bundle", projectId, bundleId],
      enabled: projectId !== undefined && bundleId !== undefined,
      queryFn: ({ signal }) =>
        callApi(
          (api) =>
            api.artifacts.getArtifactBundle({
              params: {
                projectId: decodeProjectId(projectId ?? ""),
                bundleId: bundleId ?? "",
              },
            }),
          signal,
        ),
    }),
  )
}

export function useDeleteArtifactBundle(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (bundleId: string) =>
      callApi((api) =>
        api.artifacts.deleteArtifactBundle({
          params: { projectId: decodeProjectId(projectId), bundleId },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["artifact-bundles", projectId] })
    },
  })
}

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
