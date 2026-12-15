import { CurrentProject, type GetEventArgs, type ListEventsArgs } from "@watchpost/contract"
import { EventStore } from "@watchpost/eventstore/service"
import { Effect, Option } from "effect"

import { requireScope } from "../auth/scopes.ts"
import { PageSize } from "../http/pagination.ts"

export const listEvents = Effect.fn("events.list")(function* ({ query }: ListEventsArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const projectId = yield* CurrentProject
  const pageSize = yield* PageSize
  const page = yield* store.list(projectId, {
    limit: query.limit ?? pageSize,
    cursor: Option.fromUndefinedOr(query.cursor),
    issueId: Option.fromUndefinedOr(query.issueId),
    environment: Option.fromUndefinedOr(query.environment),
    release: Option.fromUndefinedOr(query.release),
    start: Option.fromUndefinedOr(query.start),
    end: Option.fromUndefinedOr(query.end),
  })
  return { events: page.items, nextCursor: page.nextCursor }
})

export const getRawEvent = Effect.fn("events.raw")(function* ({ params }: GetEventArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const projectId = yield* CurrentProject
  yield* Effect.annotateCurrentSpan({ eventId: params.eventId })
  const stored = yield* store.get(projectId, params.eventId)
  return stored.raw
})

export const getEvent = Effect.fn("events.get")(function* ({ params }: GetEventArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const projectId = yield* CurrentProject
  yield* Effect.annotateCurrentSpan({ eventId: params.eventId })
  return yield* store.get(projectId, params.eventId)
})
