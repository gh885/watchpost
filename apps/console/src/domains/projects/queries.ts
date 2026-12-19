import { queryOptions, skipToken, useQuery } from "@tanstack/react-query"
import type { ProjectListItem } from "@watchpost/contract"
import { Effect } from "effect"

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
              ).pipe(Effect.map((data) => data.projects)),
              { signal },
            )
        : skipToken,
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
