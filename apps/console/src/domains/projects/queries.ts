import { queryOptions, skipToken, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import type { ProjectListItem } from "@watchpost/contract"
import { Effect } from "effect"
import { useEffect } from "react"

import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { ApiClient, apiRuntime } from "#/shared/api/client.ts"
import { decodeOrganizationId } from "#/shared/api/ids.ts"
import { hasId, organizationScope } from "#/shared/query/scopes.ts"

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
              ),
              { signal },
            )
        : skipToken,
      select: (data) => data.projects,
    }),
}

export function useProjects(projectId?: string) {
  const organizations = useActiveOrganization()
  const orgId = organizations.organizationId
  const query = useQuery(projectQueries.list(orgId))
  const projects = query.data ?? []
  const project =
    projectId === undefined ? projects[0] : projects.find((p) => p.projectId === projectId)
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
    organizationId: orgId,
  }
}

export function useSyncDefaultProject(projectId?: string, project?: ProjectListItem) {
  const navigate = useNavigate({ from: "/" })
  useEffect(() => {
    if (projectId !== undefined || project === undefined) return
    void navigate({ search: (prev) => ({ ...prev, projectId: project.projectId }), replace: true })
  }, [projectId, project, navigate])
}
