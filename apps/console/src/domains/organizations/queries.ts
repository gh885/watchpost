import { queryOptions, useQuery } from "@tanstack/react-query"
import { Option } from "effect"
import { authClient } from "#/auth/client.ts"

const requestFailed = (cause: unknown) => new Error(undefined, { cause })

function organizationsQueryOptions(userId: Option.Option<string>) {
  return queryOptions({
    queryKey: ["organizations", Option.getOrUndefined(userId)],
    enabled: Option.isSome(userId),
    queryFn: async ({ signal }) => {
      const result = await authClient.organization.list({ fetchOptions: { signal } })
      if (result.error) {
        throw requestFailed(result.error)
      }
      return result.data
    },
  })
}

export function useOrganizations() {
  const { data: session } = authClient.useSession()
  return useQuery(organizationsQueryOptions(Option.fromUndefinedOr(session?.user.id)))
}

export type OrganizationMember = {
  readonly id: string
  readonly name: string
  readonly email: string
}

function membersQueryOptions(userId: Option.Option<string>, organizationId: Option.Option<string>) {
  return queryOptions({
    queryKey: [
      "organization-members",
      Option.getOrUndefined(userId),
      Option.getOrUndefined(organizationId),
    ],
    enabled: Option.isSome(organizationId) && Option.isSome(userId),
    queryFn: async ({ signal }): Promise<OrganizationMember[]> => {
      const result = await authClient.organization.listMembers({
        query: { organizationId: Option.getOrElse(organizationId, () => "") },
        fetchOptions: { signal },
      })
      if (result.error) {
        throw requestFailed(result.error)
      }
      return result.data.members.map((member) => ({
        id: member.user.id,
        name: member.user.name,
        email: member.user.email,
      }))
    },
  })
}

export function useOrganizationMembers(organizationId: Option.Option<string>) {
  const { data: session } = authClient.useSession()
  return useQuery(membersQueryOptions(Option.fromUndefinedOr(session?.user.id), organizationId))
}
