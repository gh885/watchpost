import {
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import type {
  CreateProjectArgs,
  CreateProjectKeyArgs,
  OrganizationId,
  ProjectId,
  ProjectListItem,
  UpdateProjectArgs,
  UpdateProjectConfigArgs,
  UpdateProjectKeyArgs,
} from "@watchpost/contract"

import { useActiveOrganization } from "#/auth/organization.ts"
import { runApi } from "#/shared/api/client.ts"
import { compact } from "#/shared/object.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import {
  apiInfiniteQuery,
  apiQuery,
  hasId,
  organizationScope,
  projectScope,
} from "#/shared/query/queries.ts"

export const projectQueries = {
  byOrganization: (organizationId?: OrganizationId) =>
    [...organizationScope(organizationId), "projects"] as const,
  list: (organizationId?: OrganizationId) =>
    queryOptions({
      queryKey: projectQueries.byOrganization(organizationId),
      staleTime: 2 * 60_000,
      queryFn: hasId(organizationId)
        ? ({ signal }) =>
            runApi((api) => api.projects.listProjects({ query: { organizationId } }), signal).then(
              (data) => data.projects,
            )
        : skipToken,
    }),
}

export const projectConfigQueries = {
  detail: (projectId: ProjectId) =>
    apiQuery([...projectScope(projectId), "config"] as const, (api) =>
      api.projects.getProjectConfig({ params: { projectId } }),
    ),
}

export const useUpdateProjectConfig = (projectId: ProjectId) =>
  useInvalidatingMutation(
    (payload: UpdateProjectConfigArgs["payload"]) =>
      runApi((api) =>
        api.projects.updateProjectConfig({
          params: { projectId },
          payload,
        }),
      ),
    () => [[...projectScope(projectId), "config"]],
  )

export const projectKeyQueries = {
  list: (projectId: ProjectId) =>
    apiQuery([...projectScope(projectId), "keys"] as const, (api) =>
      api.projects.listProjectKeys({ params: { projectId } }),
    ),
}

export const artifactQueries = {
  all: (projectId: ProjectId) => [...projectScope(projectId), "artifacts"] as const,
  lists: (projectId: ProjectId) => [...artifactQueries.all(projectId), "list"] as const,
  list: (projectId: ProjectId, query?: string) =>
    apiInfiniteQuery([...artifactQueries.lists(projectId), { query }] as const, (api, cursor) =>
      api.artifacts.listArtifactBundles({
        params: { projectId },
        query: compact({
          limit: 25,
          query: query === undefined || query === "" ? undefined : query,
          cursor,
        }),
      }),
    ),
  details: (projectId: ProjectId) => [...artifactQueries.all(projectId), "detail"] as const,
  detail: (projectId: ProjectId, bundleId: string) =>
    apiQuery([...artifactQueries.details(projectId), bundleId] as const, (api) =>
      api.artifacts.getArtifactBundle({ params: { projectId, bundleId } }),
    ),
}

export const resolveProject = (
  projects: readonly ProjectListItem[],
  projectId?: ProjectId,
): ProjectListItem | undefined =>
  projectId === undefined
    ? projects[0]
    : projects.find((project) => project.projectId === projectId)

export const projectSlugMap = (
  projects: readonly ProjectListItem[],
): ReadonlyMap<ProjectId, string> =>
  new Map(projects.map((project) => [project.projectId, project.slug]))

export function useProjects(projectId?: ProjectId) {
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

export const useUpdateProject = (projectId: ProjectId) => {
  const { organizationId } = useActiveOrganization()
  return useInvalidatingMutation(
    (payload: UpdateProjectArgs["payload"]) =>
      runApi((api) =>
        api.projects.updateProject({
          params: { projectId },
          payload,
        }),
      ),
    () => [projectQueries.byOrganization(organizationId)],
  )
}

export const useDeleteProject = (projectId: ProjectId) => {
  const { organizationId } = useActiveOrganization()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => runApi((api) => api.projects.deleteProject({ params: { projectId } })),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: projectScope(projectId) })
      await queryClient.invalidateQueries({
        queryKey: projectQueries.byOrganization(organizationId),
      })
    },
  })
}

export const useCreateProjectKey = (projectId: ProjectId) =>
  useInvalidatingMutation(
    (input?: CreateProjectKeyArgs["payload"]) =>
      runApi((api) =>
        api.projects.createProjectKey({
          params: { projectId },
          payload: compact({ name: input?.name }),
        }),
      ),
    () => [projectKeyQueries.list(projectId).queryKey],
  )

export const useUpdateProjectKey = (projectId: ProjectId) =>
  useInvalidatingMutation(
    ({
      publicKey,
      name,
      enabled,
    }: Pick<UpdateProjectKeyArgs["params"], "publicKey"> & UpdateProjectKeyArgs["payload"]) =>
      runApi((api) =>
        api.projects.updateProjectKey({
          params: { projectId, publicKey },
          payload: compact({ name, enabled }),
        }),
      ),
    () => [projectKeyQueries.list(projectId).queryKey],
  )

export const useDeleteProjectKey = (projectId: ProjectId) =>
  useInvalidatingMutation(
    (publicKey: string) =>
      runApi((api) =>
        api.projects.deleteProjectKey({
          params: { projectId, publicKey },
        }),
      ),
    () => [projectKeyQueries.list(projectId).queryKey],
  )

export const useDeleteArtifactBundle = (projectId: ProjectId) =>
  useInvalidatingMutation(
    (bundleId: string) =>
      runApi((api) =>
        api.artifacts.deleteArtifactBundle({
          params: { projectId, bundleId },
        }),
      ),
    () => [artifactQueries.all(projectId)],
  )
