import { faker } from "@faker-js/faker"
import { OutcomeStore, type OutcomeBucketDelta } from "@watchpost/inbox/db"
import { DateTime, Effect, Option } from "effect"

import type { DemoProject } from "../scenario.ts"
import type { DemoProjectSeed } from "./events.ts"

export type DemoUsageSeed = {
  readonly usage: number
}

const DEMO_USAGE_HOURS = 14 * 24
const HOUR_SECONDS = 3_600

const EVENT_RATES: Record<
  DemoProject["kind"],
  {
    readonly error: readonly [number, number]
    readonly transaction: readonly [number, number]
  }
> = {
  web: { error: [18, 60], transaction: [80, 180] },
  api: { error: [12, 45], transaction: [120, 260] },
  worker: { error: [6, 24], transaction: [30, 90] },
}

export const seedUsage = Effect.fn("demo.seedUsage")(function* (
  projectSeeds: readonly DemoProjectSeed[],
) {
  const store = yield* OutcomeStore
  const now = yield* Effect.map(DateTime.now, DateTime.toEpochSeconds)
  const end = Math.floor(now / HOUR_SECONDS) * HOUR_SECONDS
  const start = end - DEMO_USAGE_HOURS * HOUR_SECONDS
  const deltas: OutcomeBucketDelta[] = []

  for (const seed of projectSeeds) {
    const rates = EVENT_RATES[seed.project.kind]
    for (let hour = 0; hour < DEMO_USAGE_HOURS; hour += 1) {
      const bucket = start + hour * HOUR_SECONDS
      const wave = 1 + 0.35 * Math.sin(((hour % 24) / 24) * Math.PI * 2)
      const errors = Math.max(
        1,
        Math.round(faker.number.int({ min: rates.error[0], max: rates.error[1] }) * wave),
      )
      const transactions = Math.max(
        1,
        Math.round(
          faker.number.int({ min: rates.transaction[0], max: rates.transaction[1] }) * wave,
        ),
      )
      deltas.push(
        {
          projectId: seed.projectId,
          bucket,
          category: "error",
          outcome: "accepted",
          reason: Option.none(),
          quantity: errors,
        },
        {
          projectId: seed.projectId,
          bucket,
          category: "transaction",
          outcome: "accepted",
          reason: Option.none(),
          quantity: transactions,
        },
      )
      if (hour % 19 === 0) {
        deltas.push({
          projectId: seed.projectId,
          bucket,
          category: "error",
          outcome: "rate_limited",
          reason: Option.some("project_rate_limit"),
          quantity: faker.number.int({ min: 1, max: 4 }),
        })
      }
      if (hour % 47 === 0) {
        deltas.push({
          projectId: seed.projectId,
          bucket,
          category: "error",
          outcome: "invalid",
          reason: Option.some("invalid_payload"),
          quantity: faker.number.int({ min: 1, max: 3 }),
        })
      }
      if (hour % 71 === 0) {
        deltas.push({
          projectId: seed.projectId,
          bucket,
          category: "transaction",
          outcome: "client_discard",
          reason: Option.some("client_discard"),
          quantity: faker.number.int({ min: 1, max: 5 }),
        })
      }
    }
  }

  yield* store.recordDeltas(deltas)
  const usage = deltas.reduce((total, delta) => total + delta.quantity, 0)
  return { usage } satisfies DemoUsageSeed
})
