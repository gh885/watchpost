import { NodeFileSystem, NodeHttpClient, NodeRuntime } from "@effect/platform-node"
import { alertStoreLayer, notificationOutboxLayer } from "@watchpost/alerts/db"
import { artifactStoreLayer } from "@watchpost/artifacts/db"
import { eventStoreLayer } from "@watchpost/eventstore/db"
import { events } from "@watchpost/eventstore/db/schema"
import { ingestQueueLayer, outcomeStoreLayer } from "@watchpost/inbox/db"
import { actionLogLayer, issueStoreLayer } from "@watchpost/issues/db"
import { live as postgres } from "@watchpost/postgres"
import { releaseStoreLayer } from "@watchpost/releases/db"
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
    Layer.provide(notificationOutboxLayer),
    Layer.provide(NodeHttpClient.layerFetch),
    Layer.provide([
      eventStoreLayer,
      issueStoreLayer(events),
      actionLogLayer,
      alertStoreLayer,
      ingestQueueLayer,
      outcomeStoreLayer,
      releaseStoreLayer,
    ]),
    Layer.provide(artifactStoreLayer({ retentionDays: config.artifactsRetentionDays })),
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
