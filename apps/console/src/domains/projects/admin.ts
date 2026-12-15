import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  type CreateProjectArgs,
  ProjectIdSchema,
  type UpdateProjectArgs,
} from "@watchpost/contract"
import { Option, Schema } from "effect"

import { callApi } from "#/shared/api/client.ts"

import { projectsQueryKey } from "./queries.ts"

const decodeProjectId = Schema.decodeUnknownSync(ProjectIdSchema)

const invalidateProjects = async (
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string | undefined,
  organizationId: string | undefined,
) => {
  await queryClient.invalidateQueries({ queryKey: projectsQueryKey(userId, organizationId) })
}

export function useCreateProject(userId: string | undefined, organizationId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateProjectArgs["payload"]) =>
      callApi((api) => api.projects.createProject({ payload })),
    onSuccess: () => invalidateProjects(queryClient, userId, organizationId),
  })
}

export function useUpdateProject(
  userId: string | undefined,
  organizationId: string | undefined,
  projectId: string,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpdateProjectArgs["payload"]) =>
      callApi((api) =>
        api.projects.updateProject({ params: { projectId: decodeProjectId(projectId) }, payload }),
      ),
    onSuccess: () => invalidateProjects(queryClient, userId, organizationId),
  })
}

export function useDeleteProject(
  userId: string | undefined,
  organizationId: string | undefined,
  projectId: string,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      callApi((api) =>
        api.projects.deleteProject({ params: { projectId: decodeProjectId(projectId) } }),
      ),
    onSuccess: () => invalidateProjects(queryClient, userId, organizationId),
  })
}

export function useProjectKeys(projectId: string | undefined) {
  return useQuery(
    queryOptions({
      queryKey: ["project-keys", projectId],
      enabled: projectId !== undefined,
      queryFn: ({ signal }) =>
        callApi(
          (api) =>
            api.projects.listProjectKeys({
              params: { projectId: decodeProjectId(projectId ?? "") },
            }),
          signal,
        ),
    }),
  )
}

export function useCreateProjectKey(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (name: Option.Option<string>) =>
      callApi((api) =>
        api.projects.createProjectKey({
          params: { projectId: decodeProjectId(projectId) },
          payload: Option.match(name, {
            onNone: () => ({}),
            onSome: (value) => ({ name: value }),
          }),
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["project-keys", projectId] }),
  })
}

export function useUpdateProjectKey(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      readonly publicKey: string
      readonly name: Option.Option<string>
      readonly enabled: Option.Option<boolean>
    }) =>
      callApi((api) =>
        api.projects.updateProjectKey({
          params: { projectId: decodeProjectId(projectId), publicKey: input.publicKey },
          payload: {
            ...Option.match(input.name, {
              onNone: () => ({}),
              onSome: (value) => ({ name: value }),
            }),
            ...Option.match(input.enabled, {
              onNone: () => ({}),
              onSome: (value) => ({ enabled: value }),
            }),
          },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["project-keys", projectId] }),
  })
}

export function useDeleteProjectKey(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (publicKey: string) =>
      callApi((api) =>
        api.projects.deleteProjectKey({
          params: { projectId: decodeProjectId(projectId), publicKey },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["project-keys", projectId] }),
  })
}
