import { queryOptions, useQuery } from "@tanstack/react-query"
import { Option } from "effect"

import { authClient } from "#/auth/client.ts"

const requestFailed = (cause: unknown) => new Error(undefined, { cause })

const organizationKeys = {
  list: (userId: Option.Option<string>) =>
    ["organizations", Option.getOrUndefined(userId)] as const,
  members: (userId: Option.Option<string>, organizationId: Option.Option<string>) =>
    [
      "organization-members",
      Option.getOrUndefined(userId),
      Option.getOrUndefined(organizationId),
    ] as const,
  teams: (userId: Option.Option<string>, organizationId: Option.Option<string>) =>
    [
      "organization-teams",
      Option.getOrUndefined(userId),
      Option.getOrUndefined(organizationId),
    ] as const,
}

function organizationsQueryOptions(userId: Option.Option<string>) {
  return queryOptions({
    queryKey: organizationKeys.list(userId),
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

export function useActiveOrganization() {
  const { data: session } = authClient.useSession()
  const organizations = useOrganizations()
  const organizationId =
    organizations.data?.find(
      (organization) => organization.id === session?.session.activeOrganizationId,
    )?.id ?? organizations.data?.[0]?.id
  return {
    userId: session?.user.id,
    organizationId,
    organizations: organizations.data ?? [],
    isPending: organizations.isPending,
    error: organizations.error ?? undefined,
  }
}

export type OrganizationMember = {
  readonly id: string
  readonly name: string
  readonly email: string
}

function membersQueryOptions(userId: Option.Option<string>, organizationId: Option.Option<string>) {
  return queryOptions({
    queryKey: organizationKeys.members(userId, organizationId),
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

type OrganizationTeam = {
  readonly id: string
  readonly name: string
}

function teamsQueryOptions(userId: Option.Option<string>, organizationId: Option.Option<string>) {
  return queryOptions({
    queryKey: organizationKeys.teams(userId, organizationId),
    enabled: Option.isSome(organizationId) && Option.isSome(userId),
    queryFn: async ({ signal }): Promise<OrganizationTeam[]> => {
      const result = await authClient.organization.listTeams({
        query: { organizationId: Option.getOrElse(organizationId, () => "") },
        fetchOptions: { signal },
      })
      if (result.error) {
        throw requestFailed(result.error)
      }
      return result.data.map((team) => ({ id: team.id, name: team.name }))
    },
  })
}

export function useOrganizationTeams(organizationId: Option.Option<string>) {
  const { data: session } = authClient.useSession()
  return useQuery(teamsQueryOptions(Option.fromUndefinedOr(session?.user.id), organizationId))
}

export function useOrganizationMembers(organizationId: Option.Option<string>) {
  const { data: session } = authClient.useSession()
  return useQuery(membersQueryOptions(Option.fromUndefinedOr(session?.user.id), organizationId))
}
