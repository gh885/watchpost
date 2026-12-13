import { NodeFileSystem, NodeRuntime } from "@effect/platform-node"
import { ConfigProvider, Effect, Layer, References } from "effect"
import { apiConfig } from "./config/env.ts"
import { appLayer } from "./layer.ts"

const program = Effect.gen(function* () {
  const config = yield* apiConfig
  const context = yield* Effect.context()

  return yield* Layer.launch(appLayer(config, context)).pipe(
    Effect.provideService(References.MinimumLogLevel, config.logLevel),
  )
})

NodeRuntime.runMain(
  program.pipe(
    Effect.provide([ConfigProvider.layer(ConfigProvider.fromEnv()), NodeFileSystem.layer]),
  ),
)
