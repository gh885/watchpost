import { organizationClient } from "better-auth/client/plugins"
import { createAuthClient } from "better-auth/react"

import { API_BASE_URL } from "#/shared/lib/env.ts"

export const authClient = createAuthClient({
  baseURL: API_BASE_URL,
  plugins: [organizationClient({ teams: { enabled: true } })],
  fetchOptions: { credentials: "include" },
})

export function useSessionUserId(): string | undefined {
  return authClient.useSession().data?.user.id
}
