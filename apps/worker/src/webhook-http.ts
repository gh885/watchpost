import { lookup } from "node:dns/promises"

import { NodeHttpClient } from "@effect/platform-node"
import {
  isPrivateIpAddress,
  stripIpv6Brackets,
  validateWebhookUrl,
} from "@watchpost/alerts/service"
import { Effect, Layer } from "effect"
import { FetchHttpClient } from "effect/http"

const urlOfInput = (input: RequestInfo | URL): string => {
  if (typeof input === "string") return input
  if (input instanceof URL) return input.toString()
  return input.url
}

export const assertResolvedHostPublic = async (hostname: string): Promise<void> => {
  const clean = stripIpv6Brackets(hostname)
  if (isPrivateIpAddress(clean)) {
    throw new Error(`blocked private webhook address: ${clean}`)
  }
  const records = await lookup(clean, { all: true })
  if (records.length === 0) {
    throw new Error(`webhook host did not resolve: ${clean}`)
  }
  for (const record of records) {
    if (isPrivateIpAddress(record.address)) {
      throw new Error(`webhook host resolved to private address: ${record.address}`)
    }
  }
}

export const webhookHttpClientLayer = (options?: { readonly allowPrivateTargets?: boolean }) => {
  const allowPrivateTargets = options?.allowPrivateTargets ?? false
  const safeFetch: typeof globalThis.fetch = async (input, init) => {
    const rawUrl = urlOfInput(input)
    const parsed = await Effect.runPromise(validateWebhookUrl(rawUrl, { allowPrivateTargets }))
    if (!allowPrivateTargets) {
      await assertResolvedHostPublic(parsed.hostname)
    }
    return globalThis.fetch(input, { ...init, redirect: "manual" })
  }
  return NodeHttpClient.layerFetch.pipe(
    Layer.provide(Layer.succeed(FetchHttpClient.Fetch, safeFetch)),
  )
}
