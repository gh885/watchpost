import { InvalidError } from "@watchpost/failure"
import { sql } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"
import { DateTime, Effect, Option, Schema, SchemaGetter } from "effect"

export const toDate = (seconds: number): Date => new Date(seconds * 1000)

export const toNullableDate = (value: Option.Option<number>): Date | null =>
  Option.getOrNull(Option.map(value, toDate))

export const nowEpochSeconds: Effect.Effect<number> = Effect.map(
  DateTime.now,
  (now) => DateTime.toEpochMillis(now) / 1000,
)

export const epochSeconds = Schema.Date.pipe(
  Schema.decodeTo(Schema.Finite, {
    decode: SchemaGetter.transform((date: Date) => date.getTime() / 1000),
    encode: SchemaGetter.transform((seconds: number) => toDate(seconds)),
  }),
)

export const epochMillis = Schema.Date.pipe(
  Schema.decodeTo(Schema.Finite, {
    decode: SchemaGetter.transform((date: Date) => date.getTime()),
    encode: SchemaGetter.transform((millis: number) => new Date(millis)),
  }),
)

export const epochOf = (column: AnyPgColumn) =>
  sql<number>`extract(epoch from ${column})::double precision`.mapWith(Number)

export const epochOfNullable = (column: AnyPgColumn) =>
  sql<number | null>`extract(epoch from ${column})::double precision`.mapWith((value: unknown) =>
    value === null ? null : Number(value),
  )

const MAX_EPOCH_INTERVALS = 10_000

export const epochBuckets = Effect.fnUntraced(function* (
  column: AnyPgColumn,
  start: number,
  end: number,
  step: number,
) {
  if (!Number.isSafeInteger(step) || step <= 0 || start > end) {
    return yield* new InvalidError({ detail: "无效的统计时间范围或分桶间隔" })
  }
  const first = Math.floor(start / step) * step
  const count = end === start ? 0 : Math.ceil((end - first) / step)
  if (count > MAX_EPOCH_INTERVALS) {
    return yield* new InvalidError({
      detail: `统计结果超过 ${MAX_EPOCH_INTERVALS} 个时间桶，请缩短时间范围或增大分桶间隔`,
    })
  }
  const bucket = sql`date_bin(make_interval(secs => ${step}), ${column}, to_timestamp(0))`
  return {
    timestamp: sql<number>`extract(epoch from ${bucket})::double precision`.mapWith(Number),
    intervals: Array.from({ length: count }, (_, index) => first + index * step),
  }
})
