import { NodeRuntime } from "@effect/platform-node"
import { nowEpochSeconds } from "@watchpost/postgres"
import {
  Cause,
  Clock,
  Duration,
  Effect,
  Layer,
  Logger,
  type LogLevel,
  Metric,
  References,
} from "effect"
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

export { nowEpochSeconds }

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
      incoming !== undefined && REQUEST_ID_PATTERN.test(incoming)
        ? incoming
        : yield* (yield* SecureRandom.SecureRandom).uuidV4()
    yield* Effect.annotateCurrentSpan({ "http.request_id": requestId })
    yield* HttpEffect.appendPreResponseHandler((_, response) =>
      Effect.succeed(HttpServerResponse.setHeader(response, "x-request-id", requestId)),
    )
    return yield* app.pipe(Effect.annotateLogs({ requestId }))
  }),
)

const httpRequests = Metric.counter("http.server.requests", {
  description: "HTTP 服务端请求数",
})
const httpRequestDuration = Metric.histogram("http.server.duration", {
  description: "HTTP 服务端请求耗时（毫秒）",
  boundaries: [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000],
})

const recordHttpRequest = (method: string, status: string, startedAt: number) =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis
    const attributes = { method, status }
    yield* Metric.update(Metric.withAttributes(httpRequests, attributes), 1)
    yield* Metric.update(
      Metric.withAttributes(httpRequestDuration, attributes),
      Math.max(0, now - startedAt),
    )
  })

export const httpMetricsMiddleware = HttpMiddleware.make((app) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest
    const startedAt = yield* Clock.currentTimeMillis
    return yield* app.pipe(
      Effect.tap((response) =>
        recordHttpRequest(request.method, String(response.status), startedAt),
      ),
      Effect.catchCauseIf(
        (cause) => !Cause.hasInterrupts(cause),
        (cause) =>
          recordHttpRequest(request.method, "error", startedAt).pipe(
            Effect.andThen(Effect.failCause(cause)),
          ),
      ),
    )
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
  runWithLayer(loadConfig, buildLayer, (layer) => Layer.launch(layer))
}

export const runOnce = <
  C extends { readonly logLevel: LogLevel.LogLevel; readonly logFormat?: LogFormat },
  E,
  LE,
>(
  loadConfig: Effect.Effect<C, E>,
  buildLayer: (config: C) => Layer.Layer<never, LE>,
) => {
  runWithLayer(loadConfig, buildLayer, (layer) => Effect.scoped(Layer.build(layer)))
}

const runWithLayer = <
  C extends { readonly logLevel: LogLevel.LogLevel; readonly logFormat?: LogFormat },
  E,
  A,
  LE,
>(
  loadConfig: Effect.Effect<C, E>,
  buildLayer: (config: C) => Layer.Layer<never, LE>,
  use: (layer: Layer.Layer<never, LE>) => Effect.Effect<A, LE>,
) => {
  NodeRuntime.runMain(
    Effect.flatMap(loadConfig, (config) => {
      const layer =
        config.logFormat === "json"
          ? buildLayer(config).pipe(Layer.provide(Logger.layer([Logger.consoleJson])))
          : buildLayer(config)
      return use(layer).pipe(Effect.provideService(References.MinimumLogLevel, config.logLevel))
    }).pipe(Effect.provide(configProviderLayer)),
  )
}
