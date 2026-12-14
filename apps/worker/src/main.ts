import { NodeFileSystem, NodeHttpClient, NodeRuntime } from "@effect/platform-node"
import { outbox } from "@watchpost/alerts"
import { postgres as alerts } from "@watchpost/alerts/postgres"
import { postgres as artifacts } from "@watchpost/artifacts/postgres"
import { events as eventTable, postgres as eventStore } from "@watchpost/eventstore"
import { postgres as ingest } from "@watchpost/inbox/postgres"
import { postgres as outcomes } from "@watchpost/inbox/postgres/outcomes"
import { postgres as issues } from "@watchpost/issues"
import { postgres as actions } from "@watchpost/issues/postgres/actions"
import { live as postgres } from "@watchpost/postgres"
import { postgres as releases } from "@watchpost/releases/postgres"
import { ConfigProvider, Effect, Layer, References } from "effect"
import { Digest, SecureRandom } from "effect/crypto"

import { actionConsumer } from "./action_consumer.ts"
import { alertConsumer } from "./alert_consumer.ts"
import { workerConfig } from "./config.ts"
import { consumer } from "./consumer.ts"
import { deliveryConsumer } from "./delivery_consumer.ts"
import { EventManager } from "./event_manager.ts"
import { pruner } from "./pruner.ts"

const program = Effect.gen(function* () {
  const config = yield* workerConfig
  const app = Layer.mergeAll(
    consumer(config),
    actionConsumer(config),
    alertConsumer(config),
    deliveryConsumer({
      pollMilliseconds: config.pollMilliseconds,
      maxAttempts: config.deliveryMaxAttempts,
    }),
    pruner(config.eventRetentionDays, config.inboxRetentionDays),
  ).pipe(
    Layer.provide(EventManager.layer),
    Layer.provide(outbox),
    Layer.provide(NodeHttpClient.layerFetch),
    Layer.provide([eventStore, issues(eventTable), actions, alerts, ingest, outcomes, releases]),
    Layer.provide(artifacts({ retentionDays: config.artifactsRetentionDays })),
    Layer.provide(Digest.layerWebCrypto),
    Layer.provide(SecureRandom.layerWebCrypto),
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
