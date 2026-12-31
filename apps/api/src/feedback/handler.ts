import { CurrentProject, EventIdSchema, api } from "@watchpost/contract"
import { UserFeedbackStore } from "@watchpost/eventstore/service"
import { atDecode } from "@watchpost/postgres"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Effect, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"
import { HttpApiBuilder } from "effect/http-api"

import { PageSize, pagedQuery } from "../http/pagination.ts"

const decodeEventId = Schema.decodeEffect(EventIdSchema)

const trimOption = (value: string | undefined): Option.Option<string> =>
  Option.filter(
    Option.map(Option.fromUndefinedOr(value), (text) => text.trim()),
    (text) => text.length > 0,
  )

export const feedbackHandlers = HttpApiBuilder.group(api, "feedback", (handlers) =>
  Effect.gen(function* () {
    const store = yield* UserFeedbackStore
    const random = yield* SecureRandom.SecureRandom
    const pageSize = yield* PageSize

    return handlers.handleAll({
      listFeedback: Effect.fn("feedback.list")(function* ({ query }) {
        const projectId = yield* CurrentProject
        const page = yield* store.list(projectId, {
          status: Option.fromUndefinedOr(query.status),
          environment: Option.fromUndefinedOr(query.environment),
          issueId: Option.fromUndefinedOr(query.issueId),
          eventId: Option.fromUndefinedOr(query.eventId),
          start: Option.fromUndefinedOr(query.start),
          end: Option.fromUndefinedOr(query.end),
          ...pagedQuery(query, pageSize),
        })
        return { feedback: page.items, nextCursor: page.nextCursor }
      }),

      createFeedback: Effect.fn("feedback.create")(function* ({ payload }) {
        const projectId = yield* CurrentProject
        const now = yield* nowEpochSeconds
        const generated = Hex.encode(yield* random.randomBytes(16))
        const eventId = yield* decodeEventId(generated).pipe(atDecode)
        const result = yield* store.save({
          projectId,
          eventId,
          associatedEventId: Option.fromUndefinedOr(payload.event_id),
          source: "api",
          name: trimOption(payload.name),
          email: trimOption(payload.email),
          message: payload.message,
          url: trimOption(payload.url),
          environment: trimOption(payload.environment),
          release: Option.none(),
          timestamp: now,
          receivedAt: now,
        })
        return result.feedback
      }),

      updateFeedbackStatus: Effect.fn("feedback.updateStatus")(function* ({ params, payload }) {
        const projectId = yield* CurrentProject
        yield* Effect.annotateCurrentSpan({ feedbackId: params.feedbackId, status: payload.status })
        return yield* store.setStatus(projectId, params.feedbackId, payload.status)
      }),

      deleteFeedback: Effect.fn("feedback.delete")(function* ({ params }) {
        const projectId = yield* CurrentProject
        yield* Effect.annotateCurrentSpan({ feedbackId: params.feedbackId })
        yield* store.remove(projectId, params.feedbackId)
        return { deleted: true }
      }),
    })
  }),
)
