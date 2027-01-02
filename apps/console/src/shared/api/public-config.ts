import { queryOptions, useQuery } from "@tanstack/react-query"
import type { SocialProvider } from "@watchpost/contract"

import { runApi } from "#/shared/api/client.ts"

export type PublicConfig = {
  readonly socialProviders: readonly SocialProvider[]
  readonly eventRetentionStart: number | undefined
}

const EMPTY_PUBLIC_CONFIG: PublicConfig = {
  socialProviders: [],
  eventRetentionStart: undefined,
}

const publicConfigQueryOptions = queryOptions({
  queryKey: ["public-config"],
  staleTime: 10 * 60_000,
  queryFn: async ({ signal }): Promise<PublicConfig> => {
    try {
      return await runApi((api) => api.config.getConfig(), signal)
    } catch {
      return EMPTY_PUBLIC_CONFIG
    }
  },
})

export function usePublicConfig(): PublicConfig {
  return useQuery(publicConfigQueryOptions).data ?? EMPTY_PUBLIC_CONFIG
}
