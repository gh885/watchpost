import { SOCIAL_PROVIDER_VALUES, type SocialProvider } from "@watchpost/interfaces"
import { useEffect, useState } from "react"

import { apiBaseUrl } from "#/auth/client.ts"

const isSocialProvider = (value: unknown): value is SocialProvider =>
  typeof value === "string" && (SOCIAL_PROVIDER_VALUES as ReadonlyArray<string>).includes(value)

const readProviders = (body: unknown): ReadonlyArray<SocialProvider> => {
  const candidates = (body as { socialProviders?: unknown }).socialProviders
  return Array.isArray(candidates) ? candidates.filter(isSocialProvider) : []
}

export function useSocialProviders(): ReadonlyArray<SocialProvider> {
  const [providers, setProviders] = useState<ReadonlyArray<SocialProvider>>([])

  useEffect(() => {
    let active = true
    fetch(`${apiBaseUrl}/api/config`)
      .then((response) => (response.ok ? response.json() : { socialProviders: [] }))
      .then((body) => {
        if (active) setProviders(readProviders(body))
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  return providers
}
