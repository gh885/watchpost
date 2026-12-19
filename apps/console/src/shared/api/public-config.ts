import { queryOptions, useQuery } from "@tanstack/react-query"
import { SOCIAL_PROVIDER_VALUES, type SocialProvider } from "@watchpost/identity"
import { Effect } from "effect"

import { ApiClient, apiRuntime } from "#/shared/api/client.ts"

const isSocialProvider = (value: unknown): value is SocialProvider =>
  typeof value === "string" && (SOCIAL_PROVIDER_VALUES as readonly string[]).includes(value)

type PublicConfig = {
  readonly socialProviders: readonly SocialProvider[]
  readonly eventRetentionStart: number | undefined
}

const publicConfigQueryOptions = queryOptions({
  queryKey: ["public-config"],
  staleTime: 10 * 60_000,
  queryFn: async ({ signal }): Promise<PublicConfig> => {
    try {
      const config = await apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) => api.config.getConfig()),
        { signal },
      )
      return {
        socialProviders: config.socialProviders.filter(isSocialProvider),
        eventRetentionStart: config.eventRetentionStart,
      }
    } catch {
      return { socialProviders: [], eventRetentionStart: undefined }
    }
  },
})

function usePublicConfig(): PublicConfig {
  return (
    useQuery(publicConfigQueryOptions).data ?? {
      socialProviders: [],
      eventRetentionStart: undefined,
    }
  )
}

export function useSocialProviders(): readonly SocialProvider[] {
  return usePublicConfig().socialProviders
}

export function useEventRetentionStart(): number | undefined {
  return usePublicConfig().eventRetentionStart
}
