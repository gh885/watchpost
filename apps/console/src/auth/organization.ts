import { queryOptions, skipToken, useQuery } from "@tanstack/react-query"
import type { OrganizationId } from "@watchpost/contract"

import { authClient, sessionQueries } from "#/auth/client.ts"
import { decodeOrganizationId } from "#/shared/api/ids.ts"
import { hasId, organizationScope } from "#/shared/query/queries.ts"

export type OrganizationMember = Readonly<
  Pick<(typeof authClient.$Infer.Session)["user"], "id" | "name" | "email">
>

export type OrganizationTeam = Readonly<Pick<typeof authClient.$Infer.Team, "id" | "name">>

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
  teams: (organizationId?: OrganizationId) =>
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
  members: (organizationId?: OrganizationId) =>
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

export function useActiveOrganization() {
  const session = useQuery(sessionQueries.current()).data
  const organizations = useQuery(organizationQueries.list(session?.user.id !== undefined))
  const list = organizations.data ?? []
  const activeOrganizationId =
    list.find((organization) => organization.id === session?.session.activeOrganizationId)?.id ??
    list[0]?.id
  const organizationId =
    activeOrganizationId === undefined ? undefined : decodeOrganizationId(activeOrganizationId)
  return {
    organizationId,
    organizations: list,
    isPending: organizations.isPending,
    error: organizations.error ?? undefined,
    refetch: organizations.refetch,
  }
}
