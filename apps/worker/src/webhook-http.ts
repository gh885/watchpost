import { lookup } from "node:dns/promises"

import { NodeHttpClient } from "@effect/platform-node"
import {
  isPrivateIpAddress,
  stripIpv6Brackets,
  validateWebhookUrl,
} from "@watchpost/alerts/service"
import { Effect, Layer, Schema } from "effect"
import { FetchHttpClient, HttpClient, HttpClientError, type HttpClientRequest } from "effect/http"

const TargetHostReasonSchema = Schema.Literals(["ssrf_blocked", "dns_error"])

export type TargetHostReason = typeof TargetHostReasonSchema.Type

export type TargetHostFailure = {
  readonly reason: TargetHostReason
  readonly message: string
}

class TargetHostError extends Schema.TaggedError<
  TargetHostError,
  { readonly brand: unique symbol }
>()("TargetHostError", {
  reason: TargetHostReasonSchema,
  message: Schema.String,
}) {}

const toHttpClientError = (request: HttpClientRequest.HttpClientRequest, error: TargetHostError) =>
  new HttpClientError.HttpClientError({
    reason: new HttpClientError.TransportError({ request, cause: error }),
  })

export const targetHostErrorOf = (error: unknown): TargetHostFailure | undefined => {
  if (error instanceof TargetHostError) return error
  if (HttpClientError.isHttpClientError(error) && error.reason._tag === "TransportError") {
    const cause = error.reason.cause
    if (cause instanceof TargetHostError) return cause
  }
  return undefined
}

const assertResolvedHostPublic = (hostname: string): Effect.Effect<void, TargetHostError> =>
  Effect.suspend(() => {
    const clean = stripIpv6Brackets(hostname)
    if (isPrivateIpAddress(clean)) {
      return Effect.fail(
        new TargetHostError({
          reason: "ssrf_blocked",
          message: `blocked private target address: ${clean}`,
        }),
      )
    }
    return Effect.tryPromise({
      try: () => lookup(clean, { all: true }),
      catch: () =>
        new TargetHostError({
          reason: "dns_error",
          message: `target host did not resolve: ${clean}`,
        }),
    }).pipe(
      Effect.flatMap((records) => {
        if (records.length === 0) {
          return Effect.fail(
            new TargetHostError({
              reason: "dns_error",
              message: `target host did not resolve: ${clean}`,
            }),
          )
        }
        const blocked = records.find((record) => isPrivateIpAddress(record.address))
        if (blocked !== undefined) {
          return Effect.fail(
            new TargetHostError({
              reason: "ssrf_blocked",
              message: `target host resolved to private address: ${blocked.address}`,
            }),
          )
        }
        return Effect.void
      }),
    )
  })

const validateTargetHost = (
  rawUrl: string,
  allowPrivateTargets: boolean,
): Effect.Effect<URL, TargetHostError> =>
  Effect.gen(function* () {
    const parsed = yield* validateWebhookUrl(rawUrl, { allowPrivateTargets }).pipe(
      Effect.mapError(
        () =>
          new TargetHostError({
            reason: "ssrf_blocked",
            message: "目标 URL 被安全策略拒绝",
          }),
      ),
    )
    if (!allowPrivateTargets) {
      yield* assertResolvedHostPublic(parsed.hostname)
    }
    return parsed
  })

export const webhookHttpClientLayer = (options?: { readonly allowPrivateTargets?: boolean }) => {
  const allowPrivateTargets = options?.allowPrivateTargets ?? false
  return Layer.effect(
    HttpClient.HttpClient,
    Effect.gen(function* () {
      const base = yield* HttpClient.HttpClient
      return HttpClient.transform(base, (effect, request) =>
        Effect.gen(function* () {
          yield* validateTargetHost(request.url, allowPrivateTargets).pipe(
            Effect.mapError((error) => toHttpClientError(request, error)),
          )
          return yield* effect
        }),
      )
    }),
  ).pipe(
    Layer.provide(NodeHttpClient.layerFetch),
    Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { redirect: "manual" })),
  )
}
