import { api } from "@watchpost/contract"
import { EventStore } from "@watchpost/eventstore/service"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { requireProject } from "../auth/scopes.ts"
import { PageSize, eventFilters } from "../http/pagination.ts"

export const eventsHandlers = HttpApiBuilder.group(api, "events", (handlers) =>
  Effect.gen(function* () {
    const store = yield* EventStore
    const pageSize = yield* PageSize

    return handlers.handleAll({
      listEvents: Effect.fn("events.list")(function* ({ query }) {
        const projectId = yield* requireProject("event:read")
        const page = yield* store.list(projectId, {
          ...eventFilters(query),
          query: Option.fromUndefinedOr(query.query),
          limit: query.limit ?? pageSize,
          cursor: Option.fromUndefinedOr(query.cursor),
          issueId: Option.fromUndefinedOr(query.issueId),
        })
        return { events: page.items, nextCursor: page.nextCursor }
      }),
      getRawEvent: Effect.fn("events.raw")(function* ({ params }) {
        const projectId = yield* requireProject("event:read")
        yield* Effect.annotateCurrentSpan({ eventId: params.eventId })
        return (yield* store.get(projectId, params.eventId)).raw
      }),
      getEvent: Effect.fn("events.get")(function* ({ params }) {
        const projectId = yield* requireProject("event:read")
        yield* Effect.annotateCurrentSpan({ eventId: params.eventId })
        return yield* store.get(projectId, params.eventId)
      }),
    })
  }),
)
