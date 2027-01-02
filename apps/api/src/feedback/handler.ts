import { EventIdSchema, api } from "@watchpost/contract"
import { UserFeedbackStore } from "@watchpost/eventstore/db"
import { Database, atDecode } from "@watchpost/postgres"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { Effect, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"
import { HttpApiBuilder } from "effect/http-api"

import { PageSize, pagedQuery } from "../http/pagination.ts"

const decodeEventId = Schema.decodeEffect(EventIdSchema)

const trimOption = (value: string | undefined): Option.Option<string> =>
  Option.filter(Option.fromUndefinedOr(value?.trim()), (text) => text.length > 0)

export const feedbackHandlers = HttpApiBuilder.group(api, "feedback", (handlers) =>
  Effect.gen(function* () {
    const database = yield* Database
    const store = yield* UserFeedbackStore
    const random = yield* SecureRandom.SecureRandom
    const pageSize = yield* PageSize

    return handlers.handleAll({
      listFeedback: Effect.fn("feedback.list")(function* ({ params: { projectId }, query }) {
        const page = yield* store.list(projectId, {
          status: Option.fromUndefinedOr(query.status),
          environments: query.environment ?? [],
          issueId: Option.fromUndefinedOr(query.issueId),
          eventId: Option.fromUndefinedOr(query.eventId),
          start: Option.fromUndefinedOr(query.start),
          end: Option.fromUndefinedOr(query.end),
          ...pagedQuery(query, pageSize),
        })
        return { feedback: page.items, nextCursor: page.nextCursor }
      }),

      createFeedback: Effect.fn("feedback.create")(function* ({ params: { projectId }, payload }) {
        const now = yield* nowEpochSeconds
        const bytes = yield* random.randomBytes(16)
        const eventId = yield* decodeEventId(Hex.encode(bytes)).pipe(atDecode)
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
      }, database.transaction),

      updateFeedbackStatus: Effect.fn("feedback.updateStatus")(function* ({
        params: { projectId, feedbackId },
        payload,
      }) {
        yield* Effect.annotateCurrentSpan({ status: payload.status })
        return yield* store.setStatus(projectId, feedbackId, payload.status)
      }, database.transaction),

      deleteFeedback: Effect.fn("feedback.delete")(function* ({
        params: { projectId, feedbackId },
      }) {
        yield* store.remove(projectId, feedbackId)
        return { deleted: true }
      }),
    })
  }),
)
