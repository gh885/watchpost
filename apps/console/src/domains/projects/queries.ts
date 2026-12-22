import {
  infiniteQueryOptions,
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import type {
  CreateProjectArgs,
  ProjectListItem,
  UpdateProjectArgs,
  UpdateProjectConfigArgs,
} from "@watchpost/contract"
import { Option } from "effect"

import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { runApi } from "#/shared/api/client.ts"
import { decodeOrganizationId, decodeProjectId } from "#/shared/api/ids.ts"
import { compact } from "#/shared/lib/object.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { hasId, initialCursor, organizationScope, projectScope } from "#/shared/query/queries.ts"

export const projectQueries = {
  byOrganization: (organizationId?: string) =>
    [...organizationScope(organizationId), "projects"] as const,
  list: (organizationId?: string) =>
    queryOptions({
      queryKey: projectQueries.byOrganization(organizationId),
      staleTime: 2 * 60_000,
      queryFn: hasId(organizationId)
        ? ({ signal }) =>
            runApi(
              (api) =>
                api.projects.listProjects({
                  query: { organizationId: decodeOrganizationId(organizationId) },
                }),
              signal,
            ).then((data) => data.projects)
        : skipToken,
    }),
}

export const projectConfigQueries = {
  detail: (projectId: string) =>
    queryOptions({
      queryKey: [...projectScope(projectId), "config"] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.projects.getProjectConfig({ params: { projectId: decodeProjectId(projectId) } }),
          signal,
        ),
    }),
}

export const useUpdateProjectConfig = (projectId: string) =>
  useInvalidatingMutation(
    (payload: UpdateProjectConfigArgs["payload"]) =>
      runApi((api) =>
        api.projects.updateProjectConfig({
          params: { projectId: decodeProjectId(projectId) },
          payload,
        }),
      ),
    () => [[...projectScope(projectId), "config"]],
  )

export const projectKeyQueries = {
  list: (projectId: string) =>
    queryOptions({
      queryKey: [...projectScope(projectId), "keys"] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.projects.listProjectKeys({ params: { projectId: decodeProjectId(projectId) } }),
          signal,
        ),
    }),
}

export const artifactQueries = {
  all: (projectId: string) => [...projectScope(projectId), "artifacts"] as const,
  lists: (projectId: string) => [...artifactQueries.all(projectId), "list"] as const,
  list: (projectId: string, query?: string) =>
    infiniteQueryOptions({
      queryKey: [...artifactQueries.lists(projectId), { query }] as const,
      initialPageParam: initialCursor,
      queryFn: ({ pageParam, signal }) =>
        runApi(
          (api) =>
            api.artifacts.listArtifactBundles({
              params: { projectId: decodeProjectId(projectId) },
              query: compact({
                limit: 25,
                query: query === undefined || query === "" ? undefined : query,
                cursor: pageParam,
              }),
            }),
          signal,
        ),
      getNextPageParam: (page) => Option.getOrUndefined(page.nextCursor),
    }),
  details: (projectId: string) => [...artifactQueries.all(projectId), "detail"] as const,
  detail: (projectId: string, bundleId: string) =>
    queryOptions({
      queryKey: [...artifactQueries.details(projectId), bundleId] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.artifacts.getArtifactBundle({
              params: { projectId: decodeProjectId(projectId), bundleId },
            }),
          signal,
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

export const projectSlugMap = (projects: readonly ProjectListItem[]): ReadonlyMap<string, string> =>
  new Map(projects.map((project) => [project.projectId, project.slug]))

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

export const useCreateProject = () => {
  const { organizationId } = useActiveOrganization()
  return useInvalidatingMutation(
    (payload: CreateProjectArgs["payload"]) =>
      runApi((api) => api.projects.createProject({ payload })),
    () => [projectQueries.byOrganization(organizationId)],
  )
}

export const useUpdateProject = (projectId: string) => {
  const { organizationId } = useActiveOrganization()
  return useInvalidatingMutation(
    (payload: UpdateProjectArgs["payload"]) =>
      runApi((api) =>
        api.projects.updateProject({
          params: { projectId: decodeProjectId(projectId) },
          payload,
        }),
      ),
    () => [projectQueries.byOrganization(organizationId)],
  )
}

export const useDeleteProject = (projectId: string) => {
  const { organizationId } = useActiveOrganization()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      runApi((api) =>
        api.projects.deleteProject({ params: { projectId: decodeProjectId(projectId) } }),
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
      runApi((api) =>
        api.projects.createProjectKey({
          params: { projectId: decodeProjectId(projectId) },
          payload: compact({ name: input?.name }),
        }),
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
      runApi((api) =>
        api.projects.updateProjectKey({
          params: { projectId: decodeProjectId(projectId), publicKey },
          payload: compact({ name, enabled }),
        }),
      ),
    () => [projectKeyQueries.list(projectId).queryKey],
  )

export const useDeleteProjectKey = (projectId: string) =>
  useInvalidatingMutation(
    (publicKey: string) =>
      runApi((api) =>
        api.projects.deleteProjectKey({
          params: { projectId: decodeProjectId(projectId), publicKey },
        }),
      ),
    () => [projectKeyQueries.list(projectId).queryKey],
  )

export const useDeleteArtifactBundle = (projectId: string) =>
  useInvalidatingMutation(
    (bundleId: string) =>
      runApi((api) =>
        api.artifacts.deleteArtifactBundle({
          params: { projectId: decodeProjectId(projectId), bundleId },
        }),
      ),
    () => [artifactQueries.all(projectId)],
  )
