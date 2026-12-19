import { queryOptions, useQuery } from "@tanstack/react-query"
import { organizationClient } from "better-auth/client/plugins"
import { createAuthClient } from "better-auth/react"

import { API_BASE_URL } from "#/shared/lib/env.ts"

export const authClient = createAuthClient({
  baseURL: API_BASE_URL,
  plugins: [organizationClient({ teams: { enabled: true } })],
  fetchOptions: { credentials: "include" },
})

export const sessionQueries = {
  current: () =>
    queryOptions({
      queryKey: ["auth", "session"] as const,
      staleTime: 60_000,
      queryFn: async () => {
        const result = await authClient.getSession()
        if (result.error !== null) {
          throw new Error(result.error.message, { cause: result.error })
        }
        return result.data
      },
    }),
}

export function useSessionUserId(): string | undefined {
  return useQuery(sessionQueries.current()).data?.user.id
}

export function useSessionEmail(): string | undefined {
  return useQuery(sessionQueries.current()).data?.user.email
}
