import { asProblems } from "@watchpost/api"
import type { GetEventArgs, ListEventsArgs } from "@watchpost/api"
import { CurrentProject } from "@watchpost/api"
import { EventStore } from "@watchpost/eventstore"
import { Effect } from "effect"
import { PageSize } from "../pagination.ts"
import { requireScope } from "../scopes.ts"

export const listEvents = Effect.fn("api.listEvents")(function* ({ query }: ListEventsArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const pageSize = yield* PageSize
  const page = yield* store
    .list(yield* CurrentProject, { ...query, limit: query.limit ?? pageSize })
    .pipe(asProblems)
  return { events: page.items, nextCursor: page.nextCursor }
})

export const getEvent = Effect.fn("api.getEvent")(function* ({ params }: GetEventArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  return yield* store.get(yield* CurrentProject, params.eventId).pipe(asProblems)
})
