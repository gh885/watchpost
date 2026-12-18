import { NodeFileSystem, NodeRuntime } from "@effect/platform-node"
import { faker } from "@faker-js/faker"
import { artifactStoreLayer } from "@watchpost/artifacts/db"
import { authBaseUrl, authSecret, authTrustedOrigins, databaseUrl } from "@watchpost/config"
import { eventStoreLayer } from "@watchpost/eventstore/db"
import { events as eventTable } from "@watchpost/eventstore/db/schema"
import { issueStoreLayer } from "@watchpost/issues/db"
import { live as postgres } from "@watchpost/postgres"
import { releaseStoreLayer } from "@watchpost/releases/db"
import { traceStoreLayer } from "@watchpost/traces/db"
import { Config, ConfigProvider, Console, Effect, Exit, Layer, Redacted, Schema } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { EventManager } from "worker/event-manager"

import { seedProjectEvents } from "./factories/events.ts"
import { cleanupDemoIdentity, seedDemoIdentity } from "./factories/identity.ts"
import { seedDemoProjects } from "./factories/projects.ts"
import { DEMO_PROJECTS, DEMO_SCALE_ISSUES } from "./scenario.ts"

faker.seed(20261207)

const ScaleSchema = Schema.Literals(["smoke", "demo", "large"])
const demoScale = Config.schema(ScaleSchema, "DEMO_SCALE").pipe(Config.withDefault("demo"))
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

const postgresLayer = Layer.unwrap(
  Effect.gen(function* () {
    const url = yield* databaseUrl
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

const program = Effect.gen(function* () {
  const secret = yield* authSecret
  const baseUrl = yield* authBaseUrl
  const trustedOrigins = (yield* authTrustedOrigins).map((o) => o.trim()).filter((o) => o !== "")
  const scale = yield* demoScale
  yield* cleanupDemoIdentity()
  const identity = yield* seedDemoIdentity({
    secret,
    baseUrl,
    trustedOrigins: trustedOrigins.length > 0 ? trustedOrigins : ["http://localhost:4600"],
  })
  yield* seedDemoProjects(identity)
  let issues = 0
  let events = 0
  for (const project of DEMO_PROJECTS) {
    const result = yield* seedProjectEvents(project, identity, DEMO_SCALE_ISSUES[scale])
    issues += result.issues
    events += result.events
  }
  const summary = yield* encodeSummary({
    scale,
    organizationId: identity.organizationId,
    ownerId: identity.ownerId,
    projects: DEMO_PROJECTS.length,
    issues,
    events,
  })
  yield* Console.log(summary)
})

const app = Layer.effectDiscard(program).pipe(
  Layer.provide(EventManager.layer),
  Layer.provide([
    artifactStoreLayer({ retentionDays: 90 }),
    eventStoreLayer,
    issueStoreLayer(eventTable),
    releaseStoreLayer,
    traceStoreLayer,
  ]),
  Layer.provide([Digest.layerWebCrypto, SecureRandom.layerWebCrypto, postgresLayer]),
  Layer.provide([ConfigProvider.layer(ConfigProvider.fromEnv()), NodeFileSystem.layer]),
)

NodeRuntime.runMain(Effect.provide(Effect.void, app))
