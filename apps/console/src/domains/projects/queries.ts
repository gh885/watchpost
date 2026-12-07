import { queryOptions, useQuery } from "@tanstack/react-query"
import { Schema } from "effect"
import { useEffect } from "react"
import { useNavigate } from "@tanstack/react-router"
import { OrganizationIdSchema } from "@watchpost/interfaces"
import { authClient } from "#/auth/client.ts"
import { request } from "#/shared/api/client.ts"
import { useOrganizations } from "#/domains/organizations/queries.ts"

function projectsQueryOptions(
  organizationId: string | null | undefined,
  userId: string | undefined,
) {
  return queryOptions({
    queryKey: ["projects", userId, organizationId],
    enabled: Boolean(organizationId && userId),
    queryFn: ({ signal }) =>
      request(
        (api) =>
          api.projects.listProjects({
            query: {
              organizationId: Schema.decodeUnknownSync(OrganizationIdSchema)(organizationId),
            },
          }),
        signal,
      ),
  })
}

export function useProjects(projectId?: string) {
  const navigate = useNavigate({ from: "/" })
  const { data: session } = authClient.useSession()
  const organizations = useOrganizations()
  const organizationId =
    organizations.data?.find(
      (organization) => organization.id === session?.session.activeOrganizationId,
    )?.id ?? organizations.data?.[0]?.id
  const query = useQuery({
    ...projectsQueryOptions(organizationId, session?.user.id),
    select: (data) => data.projects,
  })
  const projects = query.data ?? []
  const project =
    projectId === undefined ? projects[0] : projects.find((item) => item.projectId === projectId)
  useEffect(() => {
    if (projectId !== undefined || project === undefined) return
    void navigate({
      search: (previous) => ({ ...previous, projectId: project.projectId }),
      replace: true,
    })
  }, [projectId, project, navigate])
  return {
    ...query,
    isPending: organizations.isPending || (organizationId !== undefined && query.isPending),
    isError: organizations.isError || query.isError,
    error: organizations.error ?? query.error,
    refetch: async () => {
      await organizations.refetch()
      if (organizationId !== undefined) await query.refetch()
    },
    projects,
    project,
    userId: session?.user.id,
  }
}
