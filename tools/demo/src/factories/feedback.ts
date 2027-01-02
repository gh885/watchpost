import { faker } from "@faker-js/faker"
import {
  EventIdSchema,
  type EventId,
  type FeedbackSource,
  type ProjectId,
} from "@watchpost/contract"
import { UserFeedbackStore } from "@watchpost/eventstore/db"
import { Database } from "@watchpost/postgres"
import { DateTime, Effect, Option, Schema } from "effect"

import type { DemoProject } from "../scenario.ts"
import type { DemoProjectSeed } from "./events.ts"

export type DemoFeedbackEvent = {
  readonly project: DemoProject
  readonly projectId: ProjectId
  readonly eventId: EventId
  readonly timestamp: number
}

export type DemoFeedbackSeed = {
  readonly feedback: number
  readonly events: readonly DemoFeedbackEvent[]
}

const SOURCES: readonly FeedbackSource[] = ["user_report", "feedback", "api"]

const MESSAGES: Record<DemoProject["kind"], readonly string[]> = {
  web: [
    "Checkout button does nothing after entering my address.",
    "The order confirmation page stayed blank after payment.",
    "Search results show a spinner forever on mobile.",
  ],
  api: [
    "Order lookup returns a 500 for this account.",
    "Payment failed but the order still shows as pending.",
    "Our webhook integration receives duplicated events.",
  ],
  worker: [
    "Invoice batch stopped halfway through the night.",
    "The monthly report export never arrived.",
    "Retrying failed jobs causes the queue to stall.",
  ],
}

const URLs: Record<DemoProject["kind"], string> = {
  web: "https://shop.example.com/checkout",
  api: "https://shop.example.com/orders",
  worker: "https://worker.example.com/jobs",
}

const SOURCE_OFFSET: Record<DemoProject["kind"], number> = {
  web: 0,
  api: 1,
  worker: 2,
}

const decodeEventId = Schema.decodeUnknownEffect(EventIdSchema)
const makeEventId = () =>
  decodeEventId(faker.string.hexadecimal({ length: 32, casing: "lower", prefix: "" })).pipe(
    Effect.orDie,
  )

export const seedFeedback = Effect.fn("demo.seedFeedback")(function* (
  projectSeeds: readonly DemoProjectSeed[],
) {
  const store = yield* UserFeedbackStore
  const now = yield* Effect.map(DateTime.now, DateTime.toEpochSeconds)
  const database = yield* Database
  const events: DemoFeedbackEvent[] = []
  let feedback = 0

  for (const seed of projectSeeds) {
    const offset = SOURCE_OFFSET[seed.project.kind]
    for (const target of seed.issues.slice(0, 2)) {
      const timestamp = Math.min(target.timestamp + 30, now)
      const source = SOURCES[(offset + target.index) % SOURCES.length] ?? "user_report"
      const messages = MESSAGES[seed.project.kind]
      const message = messages[(offset + target.index) % messages.length] ?? messages[0]
      const eventId = yield* makeEventId()
      const result = yield* database.transaction(
        store.save({
          projectId: seed.projectId,
          eventId,
          associatedEventId: Option.some(target.eventId),
          source,
          name: Option.some(faker.person.fullName()),
          email: Option.some(`user${(target.index % 7) + 1}@example.com`),
          message: message ?? "Demo feedback",
          url: Option.some(URLs[seed.project.kind]),
          environment: Option.none(),
          release: Option.none(),
          timestamp,
          receivedAt: timestamp,
        }),
      )
      if (result.kind === "created") {
        feedback += 1
        events.push({ project: seed.project, projectId: seed.projectId, eventId, timestamp })
      }
    }
  }

  return { feedback, events } satisfies DemoFeedbackSeed
})
