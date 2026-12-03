import { ConfigProvider, Effect, Layer, References } from "effect"
import { Digest } from "effect/crypto"
import { NodeFileSystem, NodeRuntime } from "@effect/platform-node"
import { EventManager } from "@watchpost/event-manager"
import { postgres as eventStore } from "@watchpost/eventstore"
import { postgres as ingest } from "@watchpost/ingest/postgres"
import { postgres as issues } from "@watchpost/issues"
import { live as postgres } from "@watchpost/postgres"
import { workerConfig } from "./config.ts"
import { consumer } from "./consumer.ts"

const program = Effect.gen(function* () {
  const config = yield* workerConfig
  const app = consumer(config).pipe(
    Layer.provide(EventManager.layer),
    Layer.provide(Digest.layerWebCrypto),
    Layer.provide([eventStore, issues, ingest]),
    Layer.provide(postgres({ url: config.databaseUrl })),
  )
  return yield* Layer.launch(app).pipe(
    Effect.provideService(References.MinimumLogLevel, config.logLevel),
  )
})

NodeRuntime.runMain(
  program.pipe(
    Effect.provide([ConfigProvider.layer(ConfigProvider.fromEnv()), NodeFileSystem.layer]),
  ),
)
