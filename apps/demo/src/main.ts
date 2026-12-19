import { faker } from "@faker-js/faker"
import { artifactStoreLayer } from "@watchpost/artifacts/db"
import { eventStoreLayer } from "@watchpost/eventstore/db"
import { events as eventTable } from "@watchpost/eventstore/db/schema"
import { issueStoreLayer } from "@watchpost/issues/db"
import { live as postgres } from "@watchpost/postgres"
import { releaseStoreLayer } from "@watchpost/releases/db"
import {
  artifactsRetentionDays,
  authBaseUrl,
  authSecret,
  authTrustedOrigins,
  databaseUrl,
  logLevel,
} from "@watchpost/runtime"
import { launch } from "@watchpost/runtime/runtime"
import { traceStoreLayer } from "@watchpost/traces/db"
import { Config, Console, Effect, Exit, Layer, Redacted, Schema } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { EventManager } from "worker/event-manager"

import { seedProjectEvents } from "./factories/events.ts"
import { cleanupDemoIdentity, seedDemoIdentity } from "./factories/identity.ts"
import { seedDemoProjects } from "./factories/projects.ts"
import { DEMO_PROJECTS, DEMO_SCALE_ISSUES } from "./scenario.ts"

faker.seed(20261207)

const ScaleSchema = Schema.Literals(["smoke", "demo", "large"])

const demoConfig = Config.all({
  scale: Config.schema(ScaleSchema, "DEMO_SCALE").pipe(Config.withDefault("demo")),
  logLevel,
  authSecret,
  authBaseUrl,
  authTrustedOrigins,
  databaseUrl,
  artifactsRetentionDays,
})

const encodeSummary = Schema.encodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      scale: ScaleSchema,
      organizationId: Schema.String,
      ownerId: Schema.String,
      projects: Schema.Int,
      issues: Schema.Int,
      events: Schema.Int,
    }),
  ),
)

const postgresLayer = (url: Redacted.Redacted) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const exit = Schema.decodeExit(Schema.URLFromString)(Redacted.value(url))
      if (Exit.isFailure(exit)) return yield* Effect.die(new Error("DATABASE_URL 格式无效"))
      const { hostname, pathname } = exit.value
      if (
        !["localhost", "127.0.0.1", "::1"].includes(hostname) &&
        !pathname.toLowerCase().includes("demo")
      ) {
        return yield* Effect.die(new Error("演示种子仅允许本地数据库或库名包含 demo 的数据库"))
      }
      return postgres({ url })
    }),
  )

const program = (config: Effect.Success<typeof demoConfig>) =>
  Effect.gen(function* () {
    const trustedOrigins = config.authTrustedOrigins
      .map((origin) => origin.trim())
      .filter((origin) => origin !== "")
    yield* cleanupDemoIdentity()
    const identity = yield* seedDemoIdentity({
      secret: config.authSecret,
      baseUrl: config.authBaseUrl,
      trustedOrigins: trustedOrigins.length > 0 ? trustedOrigins : ["http://localhost:4600"],
    })
    yield* seedDemoProjects(identity)
    let issues = 0
    let events = 0
    for (const project of DEMO_PROJECTS) {
      const result = yield* seedProjectEvents(project, identity, DEMO_SCALE_ISSUES[config.scale])
      issues += result.issues
      events += result.events
    }
    const summary = yield* encodeSummary({
      scale: config.scale,
      organizationId: identity.organizationId,
      ownerId: identity.ownerId,
      projects: DEMO_PROJECTS.length,
      issues,
      events,
    })
    yield* Console.log(summary)
  })

launch(demoConfig, (config) =>
  Layer.effectDiscard(program(config)).pipe(
    Layer.provide(EventManager.layer),
    Layer.provide([
      artifactStoreLayer({ retentionDays: config.artifactsRetentionDays }),
      eventStoreLayer,
      issueStoreLayer(eventTable),
      releaseStoreLayer,
      traceStoreLayer,
    ]),
    Layer.provide([
      Digest.layerWebCrypto,
      SecureRandom.layerWebCrypto,
      postgresLayer(config.databaseUrl),
    ]),
  ),
)
