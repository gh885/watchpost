import { useQuery } from "@tanstack/react-query"
import type { CreateProjectArgs, UpdateProjectArgs } from "@watchpost/contract"
import { Option } from "effect"

import { callApi } from "#/shared/api/client.ts"
import { decodeProjectId } from "#/shared/api/ids.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"

import { projectsQueryKey } from "./queries.ts"

const paramsOf = (projectId: string) => ({ projectId: decodeProjectId(projectId) })

const useProjectsMutation = <TData, TVars>(
  userId: string | undefined,
  orgId: string | undefined,
  fn: (vars: TVars) => Promise<TData>,
) => useInvalidatingMutation(fn, () => [projectsQueryKey(userId, orgId)])

const useKeyMutation = <TData, TVars>(projectId: string, fn: (vars: TVars) => Promise<TData>) =>
  useInvalidatingMutation(fn, () => [["project-keys", projectId]])

export const useCreateProject = (userId: string | undefined, orgId: string | undefined) =>
  useProjectsMutation(userId, orgId, (payload: CreateProjectArgs["payload"]) =>
    callApi((api) => api.projects.createProject({ payload })),
  )

export const useUpdateProject = (
  userId: string | undefined,
  orgId: string | undefined,
  projectId: string,
) =>
  useProjectsMutation(userId, orgId, (payload: UpdateProjectArgs["payload"]) =>
    callApi((api) => api.projects.updateProject({ params: paramsOf(projectId), payload })),
  )

export const useDeleteProject = (
  userId: string | undefined,
  orgId: string | undefined,
  projectId: string,
) =>
  useProjectsMutation(userId, orgId, () =>
    callApi((api) => api.projects.deleteProject({ params: paramsOf(projectId) })),
  )

export const useProjectKeys = (projectId: string | undefined) =>
  useQuery({
    queryKey: ["project-keys", projectId],
    enabled: projectId !== undefined,
    queryFn: ({ signal }) =>
      callApi((api) => api.projects.listProjectKeys({ params: paramsOf(projectId ?? "") }), signal),
  })

export const useCreateProjectKey = (projectId: string) =>
  useKeyMutation(projectId, (name: Option.Option<string>) =>
    callApi((api) =>
      api.projects.createProjectKey({
        params: paramsOf(projectId),
        payload: Option.isSome(name) ? { name: name.value } : {},
      }),
    ),
  )

export const useUpdateProjectKey = (projectId: string) =>
  useKeyMutation(
    projectId,
    (input: {
      readonly publicKey: string
      readonly name: Option.Option<string>
      readonly enabled: Option.Option<boolean>
    }) =>
      callApi((api) =>
        api.projects.updateProjectKey({
          params: { ...paramsOf(projectId), publicKey: input.publicKey },
          payload: {
            ...(Option.isSome(input.name) ? { name: input.name.value } : {}),
            ...(Option.isSome(input.enabled) ? { enabled: input.enabled.value } : {}),
          },
        }),
      ),
  )

export const useDeleteProjectKey = (projectId: string) =>
  useKeyMutation(projectId, (publicKey: string) =>
    callApi((api) =>
      api.projects.deleteProjectKey({ params: { ...paramsOf(projectId), publicKey } }),
    ),
  )
