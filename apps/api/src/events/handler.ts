import {
  CurrentProject,
  toProblem,
  type GetEventArgs,
  type ListEventsArgs,
} from "@watchpost/contract"
import { EventStore } from "@watchpost/eventstore"
import { Effect, Option } from "effect"
import { PageSize } from "../pagination.ts"
import { requireScope } from "../scopes.ts"

export const listEvents = Effect.fn("api.listEvents")(function* ({ query }: ListEventsArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const pageSize = yield* PageSize
  const page = yield* store
    .list(yield* CurrentProject, {
      limit: query.limit ?? pageSize,
      cursor: Option.fromUndefinedOr(query.cursor),
      issueId: Option.fromUndefinedOr(query.issueId),
      environment: Option.fromUndefinedOr(query.environment),
      release: Option.fromUndefinedOr(query.release),
      start: Option.fromUndefinedOr(query.start),
      end: Option.fromUndefinedOr(query.end),
    })
    .pipe(Effect.mapError(toProblem))
  return { events: page.items, nextCursor: page.nextCursor }
})

export const getRawEvent = Effect.fn("api.getRawEvent")(function* ({ params }: GetEventArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const stored = yield* store
    .get(yield* CurrentProject, params.eventId)
    .pipe(Effect.mapError(toProblem))
  return stored.raw
})

export const getEvent = Effect.fn("api.getEvent")(function* ({ params }: GetEventArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const stored = yield* store
    .get(yield* CurrentProject, params.eventId)
    .pipe(Effect.mapError(toProblem))
  return stored
})
