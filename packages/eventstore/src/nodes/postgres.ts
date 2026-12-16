import { deflateSync, inflateSync } from "node:zlib"

import { type EventId, type RawEvent, RawEventSchema } from "@watchpost/events/interfaces"
import { type Queryable, atDatabase, atDecode, attemptDecode } from "@watchpost/postgres"
import { and, eq } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"

import type { StoreError } from "../service.ts"
import { eventNodes } from "./tables.ts"

const jsonCodec = Schema.fromJsonString(RawEventSchema)
const encodeNode = Schema.encodeEffect(jsonCodec)
const decodeNode = Schema.decodeEffect(jsonCodec)

const encode = (raw: RawEvent) =>
  Effect.map(encodeNode(raw), (text) => deflateSync(Buffer.from(text, "utf8"))).pipe(atDecode)

const decode = (data: Buffer): Effect.Effect<RawEvent, StoreError> =>
  attemptDecode(() => inflateSync(data).toString("utf8")).pipe(
    Effect.flatMap((text) => decodeNode(text).pipe(atDecode)),
  )

export const putNode = Effect.fn("eventstore.putNode")(function* (
  db: Queryable,
  entry: {
    readonly projectId: string
    readonly eventId: EventId
    readonly raw: RawEvent
    readonly receivedAt: Date
  },
) {
  const data = yield* encode(entry.raw)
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
  return row === undefined ? Option.none<RawEvent>() : Option.some(yield* decode(row.data))
})
