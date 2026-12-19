import { useQuery } from "@tanstack/react-query"
import { Option } from "effect"

import { authClient } from "#/auth/client.ts"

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

function useOrgScopedQuery<T>(
  scope: "organization-teams" | "organization-members",
  organizationId: Option.Option<string>,
  queryFn: (orgId: string, signal: AbortSignal) => Promise<T>,
) {
  const userId = authClient.useSession().data?.user.id
  const orgId = Option.getOrUndefined(organizationId)
  return useQuery({
    queryKey: [scope, userId, orgId],
    staleTime: 5 * 60_000,
    enabled: orgId !== undefined && userId !== undefined,
    queryFn: ({ signal }) => queryFn(orgId ?? "", signal),
  })
}

export function useOrganizations() {
  const userId = authClient.useSession().data?.user.id
  return useQuery({
    queryKey: ["organizations", userId],
    staleTime: 5 * 60_000,
    enabled: userId !== undefined,
    queryFn: ({ signal }) => runAuthOrg(authClient.organization.list({ fetchOptions: { signal } })),
  })
}

export function useActiveOrganization() {
  const { data: session } = authClient.useSession()
  const organizations = useOrganizations()
  const list = organizations.data ?? []
  const organizationId =
    list.find((organization) => organization.id === session?.session.activeOrganizationId)?.id ??
    list[0]?.id
  return {
    userId: session?.user.id,
    organizationId,
    organizations: list,
    isPending: organizations.isPending,
    error: organizations.error ?? undefined,
  }
}

export type OrganizationMember = {
  readonly id: string
  readonly name: string
  readonly email: string
}

export type OrganizationTeam = {
  readonly id: string
  readonly name: string
}

export const useOrganizationTeams = (organizationId: Option.Option<string>) =>
  useOrgScopedQuery(
    "organization-teams",
    organizationId,
    async (orgId, signal): Promise<readonly OrganizationTeam[]> => {
      const data = await runAuthOrg(
        authClient.organization.listTeams({
          query: { organizationId: orgId },
          fetchOptions: { signal },
        }),
      )
      return data.map(({ id, name }) => ({ id, name }))
    },
  )

export const useOrganizationMembers = (organizationId: Option.Option<string>) =>
  useOrgScopedQuery(
    "organization-members",
    organizationId,
    async (orgId, signal): Promise<OrganizationMember[]> => {
      const data = await runAuthOrg(
        authClient.organization.listMembers({
          query: { organizationId: orgId },
          fetchOptions: { signal },
        }),
      )
      return data.members.map(({ user: { id, name, email } }) => ({ id, name, email }))
    },
  )
