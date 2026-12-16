import { deflateSync, inflateSync } from "node:zlib"

import { type EventId, type RawEvent, RawEventSchema } from "@watchpost/events/interfaces"
import { type Queryable, atDatabase, atDecode, attemptDecode, decodeRow } from "@watchpost/postgres"
import { and, eq } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"

import { eventNodes } from "./tables.ts"

const jsonCodec = Schema.fromJsonString(RawEventSchema)
const encodeNode = Schema.encodeEffect(jsonCodec)
const decodeNode = decodeRow(jsonCodec)

export const putNode = Effect.fn("eventstore.putNode")(function* (
  db: Queryable,
  entry: {
    readonly projectId: string
    readonly eventId: EventId
    readonly raw: RawEvent
    readonly receivedAt: Date
  },
) {
  const data = yield* Effect.map(encodeNode(entry.raw), (text) =>
    deflateSync(Buffer.from(text, "utf8")),
  ).pipe(atDecode)
  yield* db
    .insert(eventNodes)
    .values({
      projectId: entry.projectId,
      eventId: entry.eventId,
      data,
      receivedAt: entry.receivedAt,
    })
    .onConflictDoUpdate({
      target: [eventNodes.projectId, eventNodes.eventId],
      set: { data, receivedAt: entry.receivedAt },
    })
    .pipe(atDatabase)
})

export const getNode = Effect.fn("eventstore.getNode")(function* (
  db: Queryable,
  projectId: string,
  eventId: EventId,
) {
  const [row] = yield* db
    .select({ data: eventNodes.data })
    .from(eventNodes)
    .where(and(eq(eventNodes.projectId, projectId), eq(eventNodes.eventId, eventId)))
    .limit(1)
    .pipe(atDatabase)
  if (row === undefined) return Option.none<RawEvent>()
  const text = yield* attemptDecode(() => inflateSync(row.data).toString("utf8"))
  return Option.some(yield* decodeNode(text))
})
