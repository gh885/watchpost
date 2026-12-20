import { sql } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"
import { Schema, SchemaGetter } from "effect"

export const toDate = (seconds: number): Date => new Date(seconds * 1000)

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

export const epochIntervals = (start: number, end: number, step: number): number[] => {
  const first = Math.floor(start / step) * step
  const count = Math.max(0, Math.ceil((end - first) / step))
  return Array.from({ length: count }, (_, index) => first + index * step)
}
