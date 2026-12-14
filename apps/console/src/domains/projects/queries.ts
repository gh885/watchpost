import { queryOptions, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { OrganizationIdSchema } from "@watchpost/contract"
import { Option, Schema } from "effect"
import { useEffect } from "react"

import { authClient } from "#/auth/client.ts"
import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { request } from "#/shared/api/client.ts"

export const projectsQueryKey = (userId: string | undefined, organizationId: string | undefined) =>
  ["projects", userId, organizationId] as const

function projectsQueryOptions(
  organizationId: Option.Option<string>,
  userId: Option.Option<string>,
) {
  return queryOptions({
    queryKey: projectsQueryKey(
      Option.getOrUndefined(userId),
      Option.getOrUndefined(organizationId),
    ),
    enabled: Option.isSome(organizationId) && Option.isSome(userId),
    queryFn: ({ signal }) =>
      request(
        (api) =>
          api.projects.listProjects({
            query: {
              organizationId: Schema.decodeSync(OrganizationIdSchema)(
                Option.getOrElse(organizationId, () => ""),
              ),
            },
          }),
        signal,
      ),
  })
}

export function useProjects(projectId?: string, options?: { readonly autoSelect?: boolean }) {
  const autoSelect = options?.autoSelect ?? true
  const navigate = useNavigate({ from: "/" })
  const { data: session } = authClient.useSession()
  const organizations = useActiveOrganization()
  const organizationId = organizations.organizationId
  const query = useQuery({
    ...projectsQueryOptions(
      Option.fromUndefinedOr(organizationId),
      Option.fromUndefinedOr(session?.user.id),
    ),
    select: (data) => data.projects,
  })
  const projects = query.data ?? []
  const project =
    projectId === undefined ? projects[0] : projects.find((item) => item.projectId === projectId)
  useEffect(() => {
    if (!autoSelect || projectId !== undefined || project === undefined) return
    void navigate({
      search: (previous) => ({ ...previous, projectId: project.projectId }),
      replace: true,
    })
  }, [autoSelect, projectId, project, navigate])
  return {
    ...query,
    isPending: organizations.isPending || (organizationId !== undefined && query.isPending),
    isError: organizations.error !== undefined || query.isError,
    error: organizations.error ?? query.error,
    refetch: async () => {
      if (organizationId !== undefined) await query.refetch()
    },
    projects,
    project,
    userId: session?.user.id,
  }
}
