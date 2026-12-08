import { SOCIAL_PROVIDER_VALUES, type SocialProvider } from "@watchpost/identity/provider"
import { useEffect, useState } from "react"

import { API_BASE_URL } from "#/shared/lib/env.ts"

const isSocialProvider = (value: unknown): value is SocialProvider =>
  typeof value === "string" && (SOCIAL_PROVIDER_VALUES as readonly string[]).includes(value)

const readProviders = (body: unknown): readonly SocialProvider[] => {
  if (typeof body !== "object" || body === null) return []
  const candidates: unknown = Reflect.get(body, "socialProviders")
  return Array.isArray(candidates) ? candidates.filter(isSocialProvider) : []
}

export function useSocialProviders(): readonly SocialProvider[] {
  const [providers, setProviders] = useState<readonly SocialProvider[]>([])

  useEffect(() => {
    let active = true
    const load = async () => {
      const response = await fetch(`${API_BASE_URL}/api/config`)
      const body: unknown = response.ok ? await response.json() : { socialProviders: [] }
      if (active) setProviders(readProviders(body))
    }
    load().catch(() => {
      if (active) setProviders([])
    })
    return () => {
      active = false
    }
  }, [])

  return providers
}
