import { randomUUID } from "node:crypto"

import { NodeRuntime } from "@effect/platform-node"
import { DateTime, Duration, Effect, Layer, Logger, type LogLevel, References } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import {
  FetchHttpClient,
  HttpEffect,
  HttpMiddleware,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http"
import { Otlp, OtlpSerialization } from "effect/observability"

import type { LogFormat } from "./deployment.ts"
import { configProviderLayer } from "./provider.ts"

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/u

export const GRACEFUL_SHUTDOWN_TIMEOUT = Duration.seconds(15)

export const webCryptoLayer = Layer.mergeAll(Digest.layerWebCrypto, SecureRandom.layerWebCrypto)

export const nowEpochSeconds: Effect.Effect<number> = Effect.map(
  DateTime.now,
  (now) => DateTime.toEpochMillis(now) / 1000,
)

export const observabilityLayer = (serviceName: string) =>
  Otlp.layerFromConfig({ resource: { serviceName } }).pipe(
    Layer.provide(OtlpSerialization.layerJson),
    Layer.provide(FetchHttpClient.layer),
  )

export const requestIdMiddleware = HttpMiddleware.make((app) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest
    const incoming = request.headers["x-request-id"]
    const requestId =
      incoming !== undefined && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID()
    yield* Effect.annotateCurrentSpan({ "http.request_id": requestId })
    yield* HttpEffect.appendPreResponseHandler((_, response) =>
      Effect.succeed(HttpServerResponse.setHeader(response, "x-request-id", requestId)),
    )
    return yield* app.pipe(Effect.annotateLogs({ requestId }))
  }),
)

export const httpServeOptions = <M>(options: {
  readonly middleware?: M
  readonly disableListenLog?: boolean
  readonly disableLogger?: boolean
}) => ({
  ...(options.middleware !== undefined ? { middleware: options.middleware } : {}),
  ...(options.disableListenLog !== undefined ? { disableListenLog: options.disableListenLog } : {}),
  ...(options.disableLogger !== undefined ? { disableLogger: options.disableLogger } : {}),
})

export const launch = <
  C extends { readonly logLevel: LogLevel.LogLevel; readonly logFormat?: LogFormat },
  E,
  LE,
>(
  loadConfig: Effect.Effect<C, E>,
  buildLayer: (config: C) => Layer.Layer<never, LE>,
) => {
  NodeRuntime.runMain(
    Effect.flatMap(loadConfig, (config) => {
      const layer =
        config.logFormat === "json"
          ? buildLayer(config).pipe(Layer.provide(Logger.layer([Logger.consoleJson])))
          : buildLayer(config)
      return Layer.launch(layer).pipe(
        Effect.provideService(References.MinimumLogLevel, config.logLevel),
      )
    }).pipe(Effect.provide(configProviderLayer)),
  )
}
