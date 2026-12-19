import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useEffect } from "react"

import { authClient } from "#/auth/client.ts"
import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { callApi } from "#/shared/api/client.ts"
import { decodeOrganizationId } from "#/shared/api/ids.ts"

export const projectsQueryKey = (userId: string | undefined, organizationId: string | undefined) =>
  ["projects", userId, organizationId] as const

export function useProjects(projectId?: string, options?: { readonly autoSelect?: boolean }) {
  const autoSelect = options?.autoSelect ?? true
  const navigate = useNavigate({ from: "/" })
  const userId = authClient.useSession().data?.user.id
  const organizations = useActiveOrganization()
  const orgId = organizations.organizationId
  const query = useQuery({
    queryKey: projectsQueryKey(userId, orgId),
    staleTime: 2 * 60_000,
    enabled: orgId !== undefined && userId !== undefined,
    queryFn: ({ signal }) =>
      callApi(
        (api) =>
          api.projects.listProjects({
            query: { organizationId: decodeOrganizationId(orgId ?? "") },
          }),
        signal,
      ),
    select: (data) => data.projects,
  })
  const projects = query.data ?? []
  const project =
    projectId === undefined ? projects[0] : projects.find((p) => p.projectId === projectId)
  useEffect(() => {
    if (!autoSelect || projectId !== undefined || project === undefined) return
    void navigate({ search: (prev) => ({ ...prev, projectId: project.projectId }), replace: true })
  }, [autoSelect, projectId, project, navigate])
  return {
    ...query,
    isPending: organizations.isPending || (orgId !== undefined && query.isPending),
    isError: organizations.error !== undefined || query.isError,
    error: organizations.error ?? query.error,
    refetch: async () => {
      if (orgId !== undefined) await query.refetch()
    },
    projects,
    project,
    userId,
  }
}
