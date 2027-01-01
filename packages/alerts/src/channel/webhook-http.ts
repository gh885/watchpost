import { lookup } from "node:dns/promises"

import { NodeHttpClient } from "@effect/platform-node"
import { Effect, Layer, Option, Schema } from "effect"
import { FetchHttpClient, HttpClient, HttpClientError, HttpClientRequest } from "effect/http"

import { isPrivateIpAddress, stripIpv6Brackets } from "./ip-address.ts"
import { parseWebhookUrl } from "./webhook.ts"

const TargetHostReasonSchema = Schema.Literals(["ssrf_blocked", "dns_error"])

const targetHostFailureFields = {
  reason: TargetHostReasonSchema,
  message: Schema.String,
}

export type TargetHostFailure = Schema.Struct.Type<typeof targetHostFailureFields>

class TargetHostError extends Schema.TaggedError<
  TargetHostError,
  { readonly brand: unique symbol }
>()("TargetHostError", targetHostFailureFields) {}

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

export type ResolvedHost = {
  readonly hostname: string
  readonly addresses: readonly string[]
}

export type ResolvedTarget = {
  readonly url: URL
  readonly host: Option.Option<ResolvedHost>
}

const resolvePublicHost = (hostname: string): Effect.Effect<ResolvedHost, TargetHostError> =>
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
        return Effect.succeed({
          hostname: clean,
          addresses: records.map((record) => record.address),
        })
      }),
    )
  })

const parseTargetHost = (
  rawUrl: string,
  allowPrivateTargets: boolean,
): Effect.Effect<ResolvedTarget, TargetHostError> =>
  Effect.gen(function* () {
    const parsed = yield* parseWebhookUrl(rawUrl, { allowPrivateTargets }).pipe(
      Effect.mapError(
        () =>
          new TargetHostError({
            reason: "ssrf_blocked",
            message: "目标 URL 被安全策略拒绝",
          }),
      ),
    )
    const host = allowPrivateTargets
      ? Option.none<ResolvedHost>()
      : yield* Effect.asSome(resolvePublicHost(parsed.hostname))
    return { url: parsed, host }
  })

export const webhookHttpClientLayer = (options?: { readonly allowPrivateTargets?: boolean }) => {
  const allowPrivateTargets = options?.allowPrivateTargets ?? false
  return Layer.effect(
    HttpClient.HttpClient,
    Effect.gen(function* () {
      const base = yield* HttpClient.HttpClient
      return HttpClient.makeWith(
        (requestEffect) =>
          Effect.flatMap(requestEffect, (request) =>
            Effect.gen(function* () {
              const target = yield* parseTargetHost(request.url, allowPrivateTargets).pipe(
                Effect.mapError((error) => toHttpClientError(request, error)),
              )
              return yield* base.postprocess(
                Effect.succeed(HttpClientRequest.setUrl(request, target.url)),
              )
            }),
          ),
        base.preprocess,
      )
    }),
  ).pipe(
    Layer.provide(NodeHttpClient.layerFetch),
    Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { redirect: "manual" })),
  )
}
