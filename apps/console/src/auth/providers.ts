import { queryOptions, useQuery } from "@tanstack/react-query"
import { SOCIAL_PROVIDER_VALUES, type SocialProvider } from "@watchpost/identity/provider"

import { API_BASE_URL } from "#/shared/lib/env.ts"

const isSocialProvider = (value: unknown): value is SocialProvider =>
  typeof value === "string" && (SOCIAL_PROVIDER_VALUES as readonly string[]).includes(value)

const readProviders = (body: unknown): readonly SocialProvider[] => {
  if (typeof body !== "object" || body === null) return []
  const candidates: unknown = Reflect.get(body, "socialProviders")
  return Array.isArray(candidates) ? candidates.filter(isSocialProvider) : []
}

const socialProvidersQueryOptions = queryOptions({
  queryKey: ["public-config", "social-providers"],
  queryFn: async ({ signal }) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/config`, { signal })
      const body: unknown = response.ok ? await response.json() : { socialProviders: [] }
      return readProviders(body)
    } catch {
      return []
    }
  },
})

export function useSocialProviders(): readonly SocialProvider[] {
  return useQuery(socialProvidersQueryOptions).data ?? []
}
