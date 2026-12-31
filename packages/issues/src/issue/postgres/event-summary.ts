import { LevelSchema, LocationSchema } from "@watchpost/events/interfaces"
import { CorruptError } from "@watchpost/failure"
import { atDatabase, decodeFirst, type Queryable } from "@watchpost/postgres"
import { count, desc, max, min, type SQL } from "drizzle-orm"
import { createSelectSchema } from "drizzle-orm/effect-schema"
import { Effect, Option, Schema, Struct } from "effect"

import type { EventTable } from "../event-table.ts"

const decodeStats = decodeFirst(
  Schema.Struct({
    count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
    firstSeen: Schema.OptionFromNullOr(Schema.Date),
    lastSeen: Schema.OptionFromNullOr(Schema.Date),
  }),
)

export const summarizeEvents = Effect.fnUntraced(function* (
  db: Queryable,
  events: EventTable,
  where: SQL | undefined,
) {
  const stats = yield* db
    .select({
      count: count(),
      firstSeen: min(events.timestamp),
      lastSeen: max(events.timestamp),
    })
    .from(events)
    .where(where)
    .pipe(atDatabase, Effect.flatMap(decodeStats))
  if (Option.isNone(stats)) return yield* new CorruptError({ reason: "事件聚合没有返回行" })
  if (stats.value.count === 0) return Option.none()
  const { firstSeen, lastSeen } = stats.value
  if (Option.isNone(firstSeen) || Option.isNone(lastSeen)) {
    return yield* new CorruptError({ reason: "非空事件聚合缺少时间范围" })
  }
  const latest = yield* db
    .select({
      eventId: events.eventId,
      title: events.title,
      level: events.level,
      location: events.location,
    })
    .from(events)
    .where(where)
    .orderBy(desc(events.timestamp), desc(events.id))
    .limit(1)
    .pipe(
      atDatabase,
      Effect.flatMap(
        decodeFirst(
          createSelectSchema(events, {
            level: Schema.OptionFromNullOr(LevelSchema),
            location: Schema.OptionFromNullOr(LocationSchema),
          }).mapFields(Struct.pick(["eventId", "title", "level", "location"])),
        ),
      ),
    )
  if (Option.isNone(latest)) return yield* new CorruptError({ reason: "非空事件聚合缺少代表事件" })
  return Option.some({
    count: stats.value.count,
    firstSeen: firstSeen.value,
    lastSeen: lastSeen.value,
    latest: latest.value,
  })
})
