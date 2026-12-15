import { NodeFileSystem, NodeRuntime } from "@effect/platform-node"
import { faker } from "@faker-js/faker"
import { artifactStoreLayer as artifacts } from "@watchpost/artifacts/db"
import { authBaseUrl, authSecret, authTrustedOrigins, databaseUrl } from "@watchpost/config"
import { eventStoreLayer as eventStorePostgres } from "@watchpost/eventstore/db"
import { events as eventTable } from "@watchpost/eventstore/db/schema"
import { issueStoreLayer as issueStorePostgres } from "@watchpost/issues/db"
import { live as postgres } from "@watchpost/postgres"
import { releaseStoreLayer as releaseStorePostgres } from "@watchpost/releases/db"
import { Config, ConfigProvider, Console, Effect, Exit, Layer, Redacted, Schema } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { EventManager } from "worker/event-manager"

import { seedProjectEvents } from "./factories/events.ts"
import { cleanupDemoIdentity, seedDemoIdentity } from "./factories/identity.ts"
import { seedDemoProjects } from "./factories/projects.ts"
import { DEMO_PROJECTS, DEMO_SCALE_ISSUES, type DemoScale } from "./scenario.ts"

faker.seed(20261207)

const parseScale = Effect.gen(function* () {
  const raw = yield* Config.String("DEMO_SCALE").pipe(Config.withDefault("demo"))
  const scale: DemoScale | undefined =
    raw === "smoke" || raw === "demo" || raw === "large" ? raw : undefined
  if (scale === undefined) {
    return yield* Effect.die(new Error(`DEMO_SCALE 仅支持 smoke/demo/large，收到：${raw}`))
  }
  return scale
})

const assertDemoDatabase = (url: Redacted.Redacted) =>
  Effect.gen(function* () {
    const exit = Schema.decodeExit(Schema.URLFromString)(Redacted.value(url))
    if (Exit.isFailure(exit)) {
      return yield* Effect.die(new Error("DATABASE_URL 格式无效"))
    }
    const parsed = exit.value
    const local = ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)
    if (local || parsed.pathname.toLowerCase().includes("demo")) return yield* Effect.void
    return yield* Effect.die(new Error("演示种子仅允许本地数据库或库名包含 demo 的数据库"))
  })

const postgresLayer = Layer.unwrap(
  Effect.gen(function* () {
    const url = yield* databaseUrl
    yield* assertDemoDatabase(url)
    return postgres({ url })
  }),
)

const program = Effect.gen(function* () {
  const secret = yield* authSecret
  const baseUrl = yield* authBaseUrl
  const configuredOrigins = yield* authTrustedOrigins
  const trustedOrigins = configuredOrigins
    .map((origin) => origin.trim())
    .filter((origin) => origin !== "")
  const scale = yield* parseScale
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
  const summary = yield* Schema.encodeEffect(
    Schema.fromJsonString(
      Schema.Struct({
        scale: Schema.Literals(["smoke", "demo", "large"]),
        organizationId: Schema.String,
        ownerId: Schema.String,
        projects: Schema.Int,
        issues: Schema.Int,
        events: Schema.Int,
      }),
    ),
  )({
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
  Layer.provide(artifacts({ retentionDays: 90 })),
  Layer.provide(SecureRandom.layerWebCrypto),
  Layer.provide(Digest.layerWebCrypto),
  Layer.provide([eventStorePostgres, issueStorePostgres(eventTable), releaseStorePostgres]),
  Layer.provide(postgresLayer),
  Layer.provide([ConfigProvider.layer(ConfigProvider.fromEnv()), NodeFileSystem.layer]),
)

NodeRuntime.runMain(Effect.provide(Effect.void, app))
