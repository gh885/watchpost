import { queryOptions, skipToken, useQuery, type QueryClient } from "@tanstack/react-query"
import { redirect, useNavigate } from "@tanstack/react-router"
import type { ProjectListItem } from "@watchpost/contract"
import { Effect } from "effect"
import { useEffect } from "react"

import { authClient, sessionQueries } from "#/auth/client.ts"
import { organizationQueries, useActiveOrganization } from "#/domains/organizations/queries.ts"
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

const resolveProject = (
  projects: readonly ProjectListItem[],
  projectId?: string,
): ProjectListItem | undefined =>
  projectId === undefined
    ? projects[0]
    : projects.find((project) => project.projectId === projectId)

let activeUserId: string | undefined

export async function ensureConsoleContext(queryClient: QueryClient) {
  const session = await queryClient.query(sessionQueries.current())
  if (session === null) {
    activeUserId = undefined
    throw redirect({ to: "/login", search: {} })
  }
  if (activeUserId !== undefined && activeUserId !== session.user.id) {
    await queryClient.cancelQueries()
    queryClient.removeQueries({
      predicate: (query) => query.queryKey[0] !== "auth",
    })
  }
  activeUserId = session.user.id

  const organizations = await queryClient.query(organizationQueries.list(true))
  const activeOrganization =
    organizations.find(
      (organization) => organization.id === session.session.activeOrganizationId,
    ) ?? organizations[0]

  if (
    activeOrganization !== undefined &&
    activeOrganization.id !== session.session.activeOrganizationId
  ) {
    await authClient.organization.setActive({ organizationId: activeOrganization.id })
    queryClient.setQueryData(sessionQueries.current().queryKey, {
      ...session,
      session: { ...session.session, activeOrganizationId: activeOrganization.id },
    })
  }

  const organizationId = activeOrganization?.id
  const projects =
    organizationId === undefined ? [] : await queryClient.query(projectQueries.list(organizationId))

  return {
    session,
    userId: session.user.id,
    organizationId,
    organizations,
    projects,
  }
}

export async function ensureProject(
  queryClient: QueryClient,
  projectId?: string,
): Promise<ProjectListItem | undefined> {
  const { projects } = await ensureConsoleContext(queryClient)
  return resolveProject(projects, projectId)
}

export async function ensureOrganizationTeams(queryClient: QueryClient): Promise<void> {
  const { organizationId } = await ensureConsoleContext(queryClient)
  if (organizationId !== undefined) {
    await queryClient.query(organizationQueries.teams(organizationId))
  }
}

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

export function useSyncDefaultProject(projectId?: string, project?: ProjectListItem) {
  const navigate = useNavigate({ from: "/" })
  useEffect(() => {
    if (projectId !== undefined || project === undefined) return
    void navigate({ search: (prev) => ({ ...prev, projectId: project.projectId }), replace: true })
  }, [projectId, project, navigate])
}
