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
