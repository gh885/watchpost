import { organizationClient } from "better-auth/client/plugins"
import { createAuthClient } from "better-auth/react"

export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4401"

export const authClient = createAuthClient({
  baseURL: apiBaseUrl,
  plugins: [organizationClient()],
  fetchOptions: { credentials: "include" },
})
