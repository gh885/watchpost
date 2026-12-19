import { NodeRuntime } from "@effect/platform-node"
import { Effect, Layer, type LogLevel, References } from "effect"

import { configProviderLayer } from "./provider.ts"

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
