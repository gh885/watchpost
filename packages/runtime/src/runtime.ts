import { NodeRuntime } from "@effect/platform-node"
import { DateTime, Effect, Layer, type LogLevel, References } from "effect"
import { Digest, SecureRandom } from "effect/crypto"

import { configProviderLayer } from "./provider.ts"

export const webCryptoLayer = Layer.mergeAll(Digest.layerWebCrypto, SecureRandom.layerWebCrypto)

export const nowEpochSeconds: Effect.Effect<number> = Effect.map(
  DateTime.now,
  (now) => DateTime.toEpochMillis(now) / 1000,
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

export const launch = <C extends { readonly logLevel: LogLevel.LogLevel }, E, LE>(
  loadConfig: Effect.Effect<C, E>,
  buildLayer: (config: C) => Layer.Layer<never, LE>,
) => {
  NodeRuntime.runMain(
    Effect.flatMap(loadConfig, (config) =>
      Layer.launch(buildLayer(config)).pipe(
        Effect.provideService(References.MinimumLogLevel, config.logLevel),
      ),
    ).pipe(Effect.provide(configProviderLayer)),
  )
}
