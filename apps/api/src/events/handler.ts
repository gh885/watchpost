import { CurrentProject, type GetEventArgs, type ListEventsArgs } from "@watchpost/contract"
import { EventStore } from "@watchpost/eventstore"
import { Effect, Option } from "effect"
import { PageSize } from "../http/pagination.ts"
import { requireScope } from "../auth/scopes.ts"
import { handleFailure } from "../http/problem.ts"

export const listEvents = Effect.fn("events.list")(function* ({ query }: ListEventsArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const pageSize = yield* PageSize
  const page = yield* store.list(yield* CurrentProject, {
    limit: query.limit ?? pageSize,
    cursor: Option.fromUndefinedOr(query.cursor),
    issueId: Option.fromUndefinedOr(query.issueId),
    environment: Option.fromUndefinedOr(query.environment),
    release: Option.fromUndefinedOr(query.release),
    start: Option.fromUndefinedOr(query.start),
    end: Option.fromUndefinedOr(query.end),
  })
  return { events: page.items, nextCursor: page.nextCursor }
}, handleFailure)

export const getRawEvent = Effect.fn("events.raw")(function* ({ params }: GetEventArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const stored = yield* store.get(yield* CurrentProject, params.eventId)
  return stored.raw
}, handleFailure)

export const getEvent = Effect.fn("events.get")(function* ({ params }: GetEventArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const stored = yield* store.get(yield* CurrentProject, params.eventId)
  return stored
}, handleFailure)
