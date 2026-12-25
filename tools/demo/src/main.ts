import { faker } from "@faker-js/faker"
import { alertStoreLayer } from "@watchpost/alerts/db"
import { outcomeStoreLayer } from "@watchpost/inbox/db"
import { EventManager, eventManagerStoresLayer } from "@watchpost/ingest"
import { cronMonitorStoreLayer, uptimeMonitorStoreLayer } from "@watchpost/monitors/db"
import {
  artifactsRetentionDays,
  authBaseUrl,
  authSecret,
  authTrustedOrigins,
  databaseUrl,
  logLevel,
} from "@watchpost/runtime"
import { runOnce, webCryptoLayer } from "@watchpost/runtime/runtime"
import { Config, Console, Effect, Layer, Schema } from "effect"

import { cleanupDemoData } from "./cleanup.ts"
import { demoPostgresLayer } from "./database.ts"
import { seedAlerts } from "./factories/alerts.ts"
import { seedAttachments } from "./factories/attachments.ts"
import { seedProjectEvents, type DemoProjectSeed } from "./factories/events.ts"
import { seedFeedback } from "./factories/feedback.ts"
import { seedDemoIdentity } from "./factories/identity.ts"
import { seedMonitors } from "./factories/monitors.ts"
import { seedDemoProjects } from "./factories/projects.ts"
import { seedReleases } from "./factories/releases.ts"
import { seedUsage } from "./factories/usage.ts"
import { seedSavedViews } from "./factories/views.ts"
import {
  DEMO_PROJECTS,
  DEMO_SCALE_ISSUES,
  DEMO_SCALE_MONITOR_CHECKS,
  DEMO_USERS,
} from "./scenario.ts"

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
      accounts: Schema.Array(
        Schema.Struct({
          email: Schema.String,
          name: Schema.String,
          role: Schema.String,
          password: Schema.String,
        }),
      ),
      projects: Schema.Int,
      issues: Schema.Int,
      events: Schema.Int,
      releases: Schema.Int,
      commits: Schema.Int,
      deploys: Schema.Int,
      alertRules: Schema.Int,
      alertHits: Schema.Int,
      alertDeliveries: Schema.Int,
      cronMonitors: Schema.Int,
      uptimeMonitors: Schema.Int,
      monitorCheckIns: Schema.Int,
      monitorIncidents: Schema.Int,
      savedViews: Schema.Int,
      feedback: Schema.Int,
      attachments: Schema.Int,
      usage: Schema.Int,
    }),
  ),
)

const program = (config: Effect.Success<typeof demoConfig>) =>
  Effect.gen(function* () {
    yield* cleanupDemoData()
    const identity = yield* seedDemoIdentity({
      secret: config.authSecret,
      baseUrl: config.authBaseUrl,
      trustedOrigins:
        config.authTrustedOrigins.length > 0
          ? config.authTrustedOrigins
          : ["http://localhost:4600"],
    })
    yield* seedDemoProjects(identity)
    const releaseSummary = yield* seedReleases(identity)

    const projectSeeds: DemoProjectSeed[] = []
    let issues = 0
    let events = 0
    for (const project of DEMO_PROJECTS) {
      const result = yield* seedProjectEvents(project, identity, DEMO_SCALE_ISSUES[config.scale])
      projectSeeds.push(result)
      issues += result.issues.length
      events += result.events
    }

    const alertSummary = yield* seedAlerts(projectSeeds)
    const monitorSummary = yield* seedMonitors(
      projectSeeds,
      DEMO_SCALE_MONITOR_CHECKS[config.scale],
    )
    const savedViews = yield* seedSavedViews(identity, projectSeeds)
    const feedbackSummary = yield* seedFeedback(projectSeeds)
    const attachments = yield* seedAttachments(projectSeeds, feedbackSummary.events)
    const usageSummary = yield* seedUsage(projectSeeds)

    const summary = yield* encodeSummary({
      scale: config.scale,
      organizationId: identity.organizationId,
      ownerId: identity.ownerId,
      accounts: DEMO_USERS.map(({ email, name, role, password }) => ({
        email,
        name,
        role,
        password,
      })),
      projects: DEMO_PROJECTS.length,
      issues,
      events,
      releases: releaseSummary.releases,
      commits: releaseSummary.commits,
      deploys: releaseSummary.deploys,
      alertRules: alertSummary.rules,
      alertHits: alertSummary.hits,
      alertDeliveries: alertSummary.deliveries,
      cronMonitors: monitorSummary.cron,
      uptimeMonitors: monitorSummary.uptime,
      monitorCheckIns: monitorSummary.checkIns,
      monitorIncidents: monitorSummary.incidents,
      savedViews,
      feedback: feedbackSummary.feedback,
      attachments,
      usage: usageSummary.usage,
    })
    yield* Console.log(summary)
  })

runOnce(demoConfig, (config) =>
  Layer.effectDiscard(program(config)).pipe(
    Layer.provide(EventManager.layer),
    Layer.provide(
      eventManagerStoresLayer({ artifactsRetentionDays: config.artifactsRetentionDays }),
    ),
    Layer.provide(
      Layer.mergeAll(
        alertStoreLayer,
        outcomeStoreLayer,
        cronMonitorStoreLayer,
        uptimeMonitorStoreLayer,
      ),
    ),
    Layer.provide([webCryptoLayer, demoPostgresLayer(config.databaseUrl)]),
  ),
)
