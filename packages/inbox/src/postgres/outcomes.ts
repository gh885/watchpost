import { USAGE_OUTCOME_VALUES, type UsageBucket } from "@watchpost/model"
import { Db, toDate, type Queryable } from "@watchpost/postgres"
import { and, asc, eq, gte, lt, lte, sql } from "drizzle-orm"
import { Effect, Layer, Option } from "effect"
import { IngestError } from "../inbox.ts"
import { OutcomeStore, type OutcomeRecord, type UsageWindow } from "../outcome.ts"
import { ingestOutcomes } from "./outcome-schema.ts"

const unavailable = (cause: unknown) => new IngestError({ code: "Unavailable", cause })

export const recordOutcomes = Effect.fn("outcomes.record")(function* (
  db: Queryable,
  projectId: string,
  receivedAt: number,
  outcomes: readonly OutcomeRecord[],
) {
  if (outcomes.length === 0) return
  yield* db
    .insert(ingestOutcomes)
    .values(
      outcomes.map((outcome) => ({
        projectId,
        eventId: Option.getOrNull(outcome.eventId),
        category: outcome.category,
        outcome: outcome.outcome,
        reason: Option.getOrNull(outcome.reason),
        quantity: outcome.quantity,
        receivedAt: toDate(receivedAt),
      })),
    )
    .pipe(Effect.mapError(unavailable))
})

export const acceptedCount = Effect.fn("outcomes.acceptedCount")(function* (
  db: Queryable,
  projectId: string,
  start: number,
  end: number,
) {
  const rows = yield* db
    .select({ value: sql<number>`coalesce(sum(${ingestOutcomes.quantity}), 0)::int` })
    .from(ingestOutcomes)
    .where(
      and(
        eq(ingestOutcomes.projectId, projectId),
        eq(ingestOutcomes.outcome, "accepted"),
        gte(ingestOutcomes.receivedAt, toDate(start)),
        lt(ingestOutcomes.receivedAt, toDate(end)),
      ),
    )
    .pipe(Effect.mapError(unavailable))
  return rows[0]?.value ?? 0
})

type MutableBucket = {
  start: number
  accepted: number
  rate_limited: number
  invalid: number
  client_discard: number
}

const emptyBucket = (start: number): MutableBucket => ({
  start,
  accepted: 0,
  rate_limited: 0,
  invalid: 0,
  client_discard: 0,
})

export const usage = Effect.fn("outcomes.usage")(function* (
  db: Queryable,
  projectId: string,
  window: UsageWindow,
) {
  const bucket = sql`date_bin(make_interval(secs => ${sql.raw(String(window.bucketSeconds))}), ${ingestOutcomes.receivedAt}, to_timestamp(0))`
  const rows = yield* db
    .select({
      start: sql<number>`extract(epoch from ${bucket})::double precision`.mapWith(Number),
      outcome: ingestOutcomes.outcome,
      value: sql<number>`coalesce(sum(${ingestOutcomes.quantity}), 0)::int`,
    })
    .from(ingestOutcomes)
    .where(
      and(
        eq(ingestOutcomes.projectId, projectId),
        gte(ingestOutcomes.receivedAt, toDate(window.start)),
        lt(ingestOutcomes.receivedAt, toDate(window.end)),
      ),
    )
    .groupBy(bucket, ingestOutcomes.outcome)
    .orderBy(asc(bucket))
    .pipe(Effect.mapError(unavailable))

  const buckets = new Map<number, MutableBucket>()
  const firstStart = Math.floor(window.start / window.bucketSeconds) * window.bucketSeconds
  for (let start = firstStart; start < window.end; start += window.bucketSeconds) {
    buckets.set(start, emptyBucket(start))
  }
  for (const row of rows) {
    const target = buckets.get(row.start) ?? emptyBucket(row.start)
    const counted = USAGE_OUTCOME_VALUES.find((outcome) => outcome === row.outcome)
    if (counted !== undefined) target[counted] += row.value
    buckets.set(row.start, target)
  }
  return [...buckets.values()] satisfies UsageBucket[]
})

export const pruneOutcomes = Effect.fn("outcomes.prune")(function* (db: Queryable, before: Date) {
  const result = yield* db
    .delete(ingestOutcomes)
    .where(lte(ingestOutcomes.receivedAt, before))
    .pipe(Effect.mapError(unavailable))
  return result.rowCount ?? 0
})

export const postgres = Layer.succeed(
  OutcomeStore,
  OutcomeStore.of({
    record: Effect.fn("OutcomeStore.record")(function* (projectId, receivedAt, outcomes) {
      return yield* recordOutcomes(yield* Db, projectId, receivedAt, outcomes)
    }),
    acceptedCount: Effect.fn("OutcomeStore.acceptedCount")(function* (projectId, start, end) {
      return yield* acceptedCount(yield* Db, projectId, start, end)
    }),
    usage: Effect.fn("OutcomeStore.usage")(function* (projectId, window) {
      return yield* usage(yield* Db, projectId, window)
    }),
    prune: Effect.fn("OutcomeStore.prune")(function* (before) {
      return yield* pruneOutcomes(yield* Db, before)
    }),
  }),
)
