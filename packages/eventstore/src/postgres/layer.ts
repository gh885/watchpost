import { Db } from "@watchpost/postgres"
import { Effect, Layer } from "effect"
import { EventStore } from "../eventstore.ts"
import { getEvent, insertEvent, listEvents, selectIssueEvent } from "./events.ts"
import { pruneNodes } from "./node.ts"

export const postgres = Layer.succeed(
  EventStore,
  EventStore.of({
    insert: Effect.fn("EventStore.insert")(function* (event, metadata) {
      return yield* insertEvent(yield* Db, event, metadata)
    }),
    list: Effect.fn("EventStore.list")(function* (projectId, options) {
      return yield* listEvents(yield* Db, projectId, options)
    }),
    selectIssueEvent: Effect.fn("EventStore.selectIssueEvent")(function* (...args) {
      return yield* selectIssueEvent(yield* Db, ...args)
    }),
    get: Effect.fn("EventStore.get")(function* (projectId, eventId) {
      return yield* getEvent(yield* Db, projectId, eventId)
    }),
    prune: Effect.fn("EventStore.prune")(function* (before) {
      return yield* pruneNodes(yield* Db, before)
    }),
  }),
)
