import {
  infiniteQueryOptions,
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from "@tanstack/react-query"
import type {
  CreateProjectArgs,
  Cursor,
  ProjectListItem,
  UpdateProjectArgs,
} from "@watchpost/contract"
import { Effect, Option } from "effect"

import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { ApiClient, apiRuntime } from "#/shared/api/client.ts"
import { decodeOrganizationId, decodeProjectId } from "#/shared/api/ids.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { hasId, organizationScope, projectScope } from "#/shared/query/scopes.ts"

export const projectQueries = {
  byOrganization: (organizationId?: string) =>
    [...organizationScope(organizationId), "projects"] as const,
  list: (organizationId?: string) =>
    queryOptions({
      queryKey: projectQueries.byOrganization(organizationId),
      staleTime: 2 * 60_000,
      queryFn: hasId(organizationId)
        ? ({ signal }) =>
            apiRuntime.runPromise(
              Effect.flatMap(ApiClient, (api) =>
                api.projects.listProjects({
                  query: { organizationId: decodeOrganizationId(organizationId) },
                }),
              ).pipe(Effect.map((data) => data.projects)),
              { signal },
            )
        : skipToken,
    }),
}

export const projectKeyQueries = {
  list: (projectId: string) =>
    queryOptions({
      queryKey: [...projectScope(projectId), "keys"] as const,
      queryFn: ({ signal }) =>
        apiRuntime.runPromise(
          Effect.flatMap(ApiClient, (api) =>
            api.projects.listProjectKeys({ params: { projectId: decodeProjectId(projectId) } }),
          ),
          { signal },
        ),
    }),
}

export const artifactQueries = {
  all: (projectId: string) => [...projectScope(projectId), "artifacts"] as const,
  lists: (projectId: string) => [...artifactQueries.all(projectId), "list"] as const,
  list: (projectId: string, query?: string) =>
    infiniteQueryOptions({
      queryKey: [...artifactQueries.lists(projectId), { query }] as const,
      initialPageParam: undefined as Cursor | undefined,
      queryFn: ({ pageParam, signal }) =>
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
        ),
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    }),
  details: (projectId: string) => [...artifactQueries.all(projectId), "detail"] as const,
  detail: (projectId: string, bundleId: string) =>
    queryOptions({
      queryKey: [...artifactQueries.details(projectId), bundleId] as const,
      queryFn: ({ signal }) =>
        apiRuntime.runPromise(
          Effect.flatMap(ApiClient, (api) =>
            api.artifacts.getArtifactBundle({
              params: { projectId: decodeProjectId(projectId), bundleId },
            }),
          ),
          { signal },
        ),
    }),
}

export const resolveProject = (
  projects: readonly ProjectListItem[],
  projectId?: string,
): ProjectListItem | undefined =>
  projectId === undefined
    ? projects[0]
    : projects.find((project) => project.projectId === projectId)

export function useProjects(projectId?: string) {
  const organizations = useActiveOrganization()
  const orgId = organizations.organizationId
  const query = useQuery(projectQueries.list(orgId))
  const projects = query.data ?? []
  const project = resolveProject(projects, projectId)
  return {
    ...query,
    isPending: organizations.isPending || (orgId !== undefined && query.isPending),
    isError: organizations.error !== undefined || query.isError,
    error: organizations.error ?? query.error,
    refetch: async () => {
      if (organizations.error !== undefined || orgId === undefined) {
        await organizations.refetch()
        return
      }
      await query.refetch()
    },
    projects,
    project,
    organizationId: orgId,
  }
}

export const useProjectKeys = (projectId: string) =>
  useSuspenseQuery(projectKeyQueries.list(projectId))

export const useCreateProject = () => {
  const { organizationId } = useActiveOrganization()
  return useInvalidatingMutation(
    (payload: CreateProjectArgs["payload"]) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) => api.projects.createProject({ payload })),
      ),
    () => [projectQueries.byOrganization(organizationId)],
  )
}

export const useUpdateProject = (projectId: string) => {
  const { organizationId } = useActiveOrganization()
  return useInvalidatingMutation(
    (payload: UpdateProjectArgs["payload"]) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.projects.updateProject({
            params: { projectId: decodeProjectId(projectId) },
            payload,
          }),
        ),
      ),
    () => [projectQueries.byOrganization(organizationId)],
  )
}

export const useDeleteProject = (projectId: string) => {
  const { organizationId } = useActiveOrganization()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.projects.deleteProject({ params: { projectId: decodeProjectId(projectId) } }),
        ),
      ),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: projectScope(projectId) })
      await queryClient.invalidateQueries({
        queryKey: projectQueries.byOrganization(organizationId),
      })
    },
  })
}

export const useCreateProjectKey = (projectId: string) =>
  useInvalidatingMutation(
    (input?: { readonly name?: string }) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.projects.createProjectKey({
            params: { projectId: decodeProjectId(projectId) },
            payload: input?.name === undefined ? {} : { name: input.name },
          }),
        ),
      ),
    () => [projectKeyQueries.list(projectId).queryKey],
  )

export const useUpdateProjectKey = (projectId: string) =>
  useInvalidatingMutation(
    ({
      publicKey,
      name,
      enabled,
    }: {
      readonly publicKey: string
      readonly name?: string
      readonly enabled?: boolean
    }) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.projects.updateProjectKey({
            params: { projectId: decodeProjectId(projectId), publicKey },
            payload: {
              ...(name === undefined ? {} : { name }),
              ...(enabled === undefined ? {} : { enabled }),
            },
          }),
        ),
      ),
    () => [projectKeyQueries.list(projectId).queryKey],
  )

export const useDeleteProjectKey = (projectId: string) =>
  useInvalidatingMutation(
    (publicKey: string) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.projects.deleteProjectKey({
            params: { projectId: decodeProjectId(projectId), publicKey },
          }),
        ),
      ),
    () => [projectKeyQueries.list(projectId).queryKey],
  )

export const useArtifactBundles = (projectId: string, query?: string) =>
  useSuspenseInfiniteQuery(artifactQueries.list(projectId, query))

export const useArtifactBundle = (projectId: string, bundleId: string) =>
  useSuspenseQuery(artifactQueries.detail(projectId, bundleId))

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
