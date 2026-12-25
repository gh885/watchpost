import { DEFAULT_ATTACHMENT_TYPE } from "@watchpost/events/interfaces"
import { AttachmentStore } from "@watchpost/eventstore/service"
import { Effect, Option, Schema } from "effect"

import type { DemoProjectSeed } from "./events.ts"
import type { DemoFeedbackEvent } from "./feedback.ts"

const textEncoder = new TextEncoder()
const FEEDBACK_IMAGE = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=",
    "base64",
  ),
)

const encodeIssueContext = Schema.encodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      project: Schema.String,
      issue: Schema.String,
      event_id: Schema.String,
      environment: Schema.String,
      release: Schema.String,
      captured_at: Schema.Finite,
    }),
  ),
)

export const seedAttachments = Effect.fn("demo.seedAttachments")(function* (
  projectSeeds: readonly DemoProjectSeed[],
  feedbackEvents: readonly DemoFeedbackEvent[],
) {
  const store = yield* AttachmentStore
  let total = 0

  for (const seed of projectSeeds) {
    for (const [slot, issue] of seed.issues.slice(0, 2).entries()) {
      const payload =
        slot === 0
          ? yield* encodeIssueContext({
              project: seed.project.slug,
              issue: issue.title,
              event_id: issue.eventId,
              environment: issue.environment,
              release: issue.release,
              captured_at: issue.timestamp,
            }).pipe(Effect.orDie)
          : [
              `[demo] ${seed.project.slug} diagnostic log`,
              `issue: ${issue.title}`,
              `event_id: ${issue.eventId}`,
              `release=${issue.release} environment=${issue.environment}`,
              "request completed with status 500 after 1.8s",
            ].join("\n")
      yield* store.save({
        projectId: seed.projectId,
        eventId: issue.eventId,
        issueId: Option.none(),
        name:
          slot === 0
            ? `${seed.project.slug}-error-context.json`
            : `${seed.project.slug}-request.log`,
        type: DEFAULT_ATTACHMENT_TYPE,
        contentType: Option.some(slot === 0 ? "application/json" : "text/plain"),
        data: textEncoder.encode(payload),
        receivedAt: issue.timestamp + 5,
      })
      total += 1
    }
  }

  for (const feedback of feedbackEvents) {
    yield* store.save({
      projectId: feedback.projectId,
      eventId: feedback.eventId,
      issueId: Option.none(),
      name: `${feedback.project.slug}-feedback.png`,
      type: DEFAULT_ATTACHMENT_TYPE,
      contentType: Option.some("image/png"),
      data: FEEDBACK_IMAGE,
      receivedAt: feedback.timestamp + 5,
    })
    total += 1
  }

  return total
})
