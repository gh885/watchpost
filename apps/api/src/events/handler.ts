import {
  CurrentProject,
  asProblems,
  type EventSummarySchema,
  type GetEventArgs,
  type ListEventsArgs,
  type StoredEventSchema,
} from "@watchpost/contract"
import { type EventSummary, EventStore, type StoredEvent } from "@watchpost/eventstore"
import { Effect, Option } from "effect"
import { PageSize } from "../pagination.ts"
import { requireScope } from "../scopes.ts"

const toEventSummary = (event: EventSummary): typeof EventSummarySchema.Type => ({
  event_id: event.event_id,
  issue_id: event.issue_id,
  type: event.type,
  level: event.level,
  environment: event.environment,
  release: event.release,
  timestamp: event.timestamp,
  received_at: event.received_at,
  title: event.title,
  location: event.location,
})

const toStoredEvent = (event: StoredEvent): typeof StoredEventSchema.Type => ({
  event: event.event,
  raw: event.raw,
  issue_id: event.issue_id,
  received_at: event.received_at,
  config_revision: event.config_revision,
  grouping: {
    strategy: event.grouping.strategy,
    source: event.grouping.source,
    components: event.grouping.components,
    hash: event.grouping.hash,
  },
})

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
    .pipe(asProblems)
  return { events: page.items.map(toEventSummary), nextCursor: page.nextCursor }
})

export const getEvent = Effect.fn("api.getEvent")(function* ({ params }: GetEventArgs) {
  yield* requireScope("event:read")
  const store = yield* EventStore
  const stored = yield* store.get(yield* CurrentProject, params.eventId).pipe(asProblems)
  return toStoredEvent(stored)
})
