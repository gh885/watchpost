import { queryOptions, skipToken, useQuery } from "@tanstack/react-query"

import { authClient, sessionQueries, useSessionUserId } from "#/auth/client.ts"
import { hasId, organizationScope } from "#/shared/query/scopes.ts"

export type OrganizationMember = {
  readonly id: string
  readonly name: string
  readonly email: string
}

export type OrganizationTeam = {
  readonly id: string
  readonly name: string
}

async function runAuthOrg<T>(
  call: Promise<
    { readonly data: T; readonly error: null } | { readonly data: null; readonly error: object }
  >,
): Promise<NonNullable<T>> {
  const result = await call
  if (result.error !== null || result.data === null || result.data === undefined) {
    throw new Error(undefined, { cause: result.error })
  }
  return result.data
}

export const organizationQueries = {
  all: ["organizations"] as const,
  list: (enabled = true) =>
    queryOptions({
      queryKey: [...organizationQueries.all, "list"] as const,
      staleTime: 5 * 60_000,
      queryFn: enabled
        ? ({ signal }) => runAuthOrg(authClient.organization.list({ fetchOptions: { signal } }))
        : skipToken,
    }),
  teams: (organizationId?: string) =>
    queryOptions({
      queryKey: [...organizationScope(organizationId), "teams"] as const,
      staleTime: 5 * 60_000,
      queryFn: hasId(organizationId)
        ? async ({ signal }): Promise<readonly OrganizationTeam[]> => {
            const data = await runAuthOrg(
              authClient.organization.listTeams({
                query: { organizationId },
                fetchOptions: { signal },
              }),
            )
            return data.map(({ id, name }) => ({ id, name }))
          }
        : skipToken,
    }),
  members: (organizationId?: string) =>
    queryOptions({
      queryKey: [...organizationScope(organizationId), "members"] as const,
      staleTime: 5 * 60_000,
      queryFn: hasId(organizationId)
        ? async ({ signal }): Promise<OrganizationMember[]> => {
            const data = await runAuthOrg(
              authClient.organization.listMembers({
                query: { organizationId },
                fetchOptions: { signal },
              }),
            )
            return data.members.map(({ user: { id, name, email } }) => ({ id, name, email }))
          }
        : skipToken,
    }),
}

function useOrganizations() {
  const userId = useSessionUserId()
  return useQuery(organizationQueries.list(userId !== undefined))
}

export function useActiveOrganization() {
  const session = useQuery(sessionQueries.current()).data
  const organizations = useOrganizations()
  const list = organizations.data ?? []
  const organizationId =
    list.find((organization) => organization.id === session?.session.activeOrganizationId)?.id ??
    list[0]?.id
  return {
    organizationId,
    organizations: list,
    isPending: organizations.isPending,
    error: organizations.error ?? undefined,
    refetch: organizations.refetch,
  }
}

export function useOrganizationTeams(organizationId?: string) {
  return useQuery(organizationQueries.teams(organizationId))
}

export function useOrganizationMembers(organizationId?: string) {
  return useQuery(organizationQueries.members(organizationId))
}
