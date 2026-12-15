import { Db } from "@watchpost/postgres"
import { Effect, Layer } from "effect"

import {
  getEvent,
  insertEvent,
  listEvents,
  pruneEvents,
  selectIssueEvent,
  writeEventBody,
} from "../events/postgres.ts"
import { EventStore } from "../events/service.ts"
import { pruneNodes } from "../nodes/postgres.ts"

export const eventStoreLayer = Layer.succeed(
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
    writeBody: Effect.fn("EventStore.writeBody")(function* (event, receivedAt) {
      return yield* writeEventBody(yield* Db, event, receivedAt)
    }),
    prune: Effect.fn("EventStore.prune")(function* (before, batchSize) {
      const db = yield* Db
      const events = yield* pruneEvents(db, before, batchSize)
      const nodes = yield* pruneNodes(db, before, batchSize)
      return { events, nodes }
    }),
  }),
)
