import { queryOptions, useQuery } from "@tanstack/react-query"
import { authClient } from "#/auth/client.ts"

function organizationsQueryOptions(userId: string | undefined) {
  return queryOptions({
    queryKey: ["organizations", userId],
    enabled: Boolean(userId),
    queryFn: async ({ signal }) => {
      const result = await authClient.organization.list({ fetchOptions: { signal } })
      if (result.error) throw result.error
      return result.data
    },
  })
}

export function useOrganizations() {
  const { data: session } = authClient.useSession()
  return useQuery(organizationsQueryOptions(session?.user.id))
}

export type OrganizationMember = {
  readonly id: string
  readonly name: string
  readonly email: string
}

function membersQueryOptions(userId: string | undefined, organizationId: string | undefined) {
  return queryOptions({
    queryKey: ["organization-members", userId, organizationId],
    enabled: Boolean(organizationId && userId),
    queryFn: async ({ signal }): Promise<Array<OrganizationMember>> => {
      const result = await authClient.organization.listMembers({
        query: { organizationId: organizationId ?? "" },
        fetchOptions: { signal },
      })
      if (result.error) throw result.error
      return result.data.members.map((member) => ({
        id: member.user.id,
        name: member.user.name,
        email: member.user.email,
      }))
    },
  })
}

export function useOrganizationMembers(organizationId: string | undefined) {
  const { data: session } = authClient.useSession()
  return useQuery(membersQueryOptions(session?.user.id, organizationId))
}
