import {
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import type { CreateProjectArgs, UpdateProjectArgs } from "@watchpost/contract"
import { Effect } from "effect"

import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { ApiClient, apiRuntime } from "#/shared/api/client.ts"
import { decodeProjectId } from "#/shared/api/ids.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { hasId, projectScope } from "#/shared/query/scopes.ts"

import { projectQueries } from "./queries.ts"

const projectKeyQueries = {
  list: (projectId?: string) =>
    queryOptions({
      queryKey: [...projectScope(projectId), "keys"] as const,
      queryFn: hasId(projectId)
        ? ({ signal }) =>
            apiRuntime.runPromise(
              Effect.flatMap(ApiClient, (api) =>
                api.projects.listProjectKeys({ params: { projectId: decodeProjectId(projectId) } }),
              ),
              { signal },
            )
        : skipToken,
    }),
}

export const useProjectKeys = (projectId?: string) => useQuery(projectKeyQueries.list(projectId))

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
