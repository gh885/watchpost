import { faker } from "@faker-js/faker"
import type { AlertAction, AlertCondition } from "@watchpost/alerts"
import { AlertStore, type HitInput } from "@watchpost/alerts/service"
import { Database } from "@watchpost/postgres"
import { Effect, Option } from "effect"

import type { DemoIssueSeed, DemoProjectSeed } from "./events.ts"

export type DemoAlertSeed = {
  readonly rules: number
  readonly hits: number
  readonly deliveries: number
}

type AlertRuleSpec = {
  readonly name: string
  readonly environment: Option.Option<string>
  readonly condition: AlertCondition
  readonly throttleSeconds: number
  readonly actions: readonly AlertAction[]
}

const buildRuleSpecs = (productionOnly: boolean): readonly AlertRuleSpec[] => [
  {
    name: "New issue in production",
    environment: productionOnly ? Option.some("production") : Option.none(),
    condition: { type: "new_issue" },
    throttleSeconds: 300,
    actions: [{ type: "email", to: "demo@watchpost.dev" }],
  },
  {
    name: "Production error spike",
    environment: Option.none(),
    condition: { type: "event_frequency", threshold: 5, window_seconds: 3600 },
    throttleSeconds: 600,
    actions: [
      { type: "email", to: "oncall@watchpost.dev" },
      { type: "webhook", url: "https://hooks.example.com/watchpost-demo" },
    ],
  },
  {
    name: "Error regression alert",
    environment: Option.none(),
    condition: { type: "regression" },
    throttleSeconds: 900,
    actions: [{ type: "email", to: "manager@watchpost.dev" }],
  },
]

export const seedAlerts = Effect.fn("demo.seedAlerts")(function* (
  projectSeeds: readonly DemoProjectSeed[],
) {
  const store = yield* AlertStore
  const database = yield* Database
  let ruleCount = 0
  let hitCount = 0
  let deliveryCount = 0
  const pendingHits: HitInput[] = []

  for (const seed of projectSeeds) {
    if (seed.issues.length === 0) continue
    const productionIssues = seed.issues.filter((issue) => issue.environment === "production")
    const productionOnly = productionIssues.length > 0
    const specs = buildRuleSpecs(productionOnly)
    const rules = yield* Effect.forEach(
      specs,
      (spec) =>
        store.createRule({
          projectId: seed.projectId,
          name: spec.name,
          environment: spec.environment,
          condition: spec.condition,
          throttleSeconds: spec.throttleSeconds,
          enabled: true,
          actions: spec.actions,
        }),
      { concurrency: 1 },
    )
    ruleCount += rules.length

    const pushHit = (ruleIndex: number, target: DemoIssueSeed | undefined, observed: number) => {
      const rule = rules[ruleIndex]
      if (rule === undefined || target === undefined) return
      pendingHits.push({
        ruleId: rule.id,
        ruleName: rule.name,
        actions: rule.actions,
        projectId: seed.projectId,
        issueId: target.issueId,
        eventId: target.eventId,
        environment: Option.some(target.environment),
        condition: rule.condition,
        observed,
        firedAt: target.timestamp,
      })
      hitCount += 1
      deliveryCount += rule.actions.length
    }

    const newIssueTargets = (productionOnly ? productionIssues : seed.issues).slice(0, 2)
    for (const target of newIssueTargets) {
      pushHit(0, target, 1)
    }

    for (const target of seed.issues.slice(0, 2)) {
      pushHit(1, target, 5 + faker.number.int({ min: 1, max: 6 }))
    }

    const regressionTarget = seed.issues.find((issue) => issue.status !== "unresolved")
    pushHit(2, regressionTarget, 1)
  }

  yield* database.transaction(
    Effect.forEach(pendingHits, (hit) => store.record(hit), {
      concurrency: 1,
      discard: true,
    }),
  )

  return { rules: ruleCount, hits: hitCount, deliveries: deliveryCount } satisfies DemoAlertSeed
})
