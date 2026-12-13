import {
  UnavailableError,
  USAGE_OUTCOME_VALUES,
  withCause,
  type UsageBucket,
} from "@watchpost/model"
import { Db, toDate, type Queryable } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects/model"
import { and, asc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import {
  OutcomeStore,
  type Outcome,
  type OutcomeRecord,
  type UsageSeries,
  type UsageSeriesQuery,
  type UsageWindow,
} from "../outcome.ts"
import { ingestOutcomes } from "./outcome-schema.ts"

const unavailable = (cause: unknown) => withCause(new UnavailableError(), cause)

const decodeProjectId = Schema.decodeUnknownOption(ProjectIdSchema)

export const recordOutcomes = Effect.fn("outcomes.record")(function* (
  db: Queryable,
  projectId: ProjectId,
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
  projectId: ProjectId,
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

const bucketStart = (value: number, intervalSeconds: number) =>
  Math.floor(value / intervalSeconds) * intervalSeconds

const intervalsOf = (query: UsageSeriesQuery): number[] => {
  const intervals: number[] = []
  for (
    let start = bucketStart(query.start, query.intervalSeconds);
    start < query.end;
    start += query.intervalSeconds
  ) {
    intervals.push(start)
  }
  return intervals
}

type MutableGroup = {
  outcome: Option.Option<Outcome>
  reason: Option.Option<string>
  projectId: Option.Option<ProjectId>
  counts: Map<number, number>
  totals: number
}

const groupKey = (
  query: UsageSeriesQuery,
  row: { readonly projectId: string; readonly outcome: string; readonly reason: string | null },
) =>
  query.groupBy
    .map((dimension) =>
      dimension === "project"
        ? row.projectId
        : dimension === "outcome"
          ? row.outcome
          : (row.reason ?? ""),
    )
    .join("\u0000")

export const usageSeries = Effect.fn("outcomes.usageSeries")(function* (
  db: Queryable,
  query: UsageSeriesQuery,
) {
  const intervals = intervalsOf(query)
  const groups = new Map<string, MutableGroup>()
  if (query.projectIds.length > 0 && intervals.length > 0) {
    const bucket = sql`date_bin(make_interval(secs => ${sql.raw(String(query.intervalSeconds))}), ${ingestOutcomes.receivedAt}, to_timestamp(0))`
    const rows = yield* db
      .select({
        start: sql<number>`extract(epoch from ${bucket})::double precision`.mapWith(Number),
        projectId: ingestOutcomes.projectId,
        outcome: ingestOutcomes.outcome,
        reason: ingestOutcomes.reason,
        value: sql<number>`coalesce(sum(${ingestOutcomes.quantity}), 0)::int`.mapWith(Number),
      })
      .from(ingestOutcomes)
      .where(
        and(
          inArray(ingestOutcomes.projectId, [...query.projectIds]),
          gte(ingestOutcomes.receivedAt, toDate(query.start)),
          lt(ingestOutcomes.receivedAt, toDate(query.end)),
        ),
      )
      .groupBy(bucket, ingestOutcomes.projectId, ingestOutcomes.outcome, ingestOutcomes.reason)
      .orderBy(asc(bucket))
      .pipe(Effect.mapError(unavailable))

    for (const row of rows) {
      const key = groupKey(query, row)
      const group =
        groups.get(key) ??
        ({
          outcome: query.groupBy.includes("outcome") ? Option.some(row.outcome) : Option.none(),
          reason: query.groupBy.includes("reason")
            ? Option.fromNullishOr(row.reason)
            : Option.none(),
          projectId: query.groupBy.includes("project")
            ? decodeProjectId(row.projectId)
            : Option.none(),
          counts: new Map<number, number>(),
          totals: 0,
        } satisfies MutableGroup)
      group.counts.set(row.start, (group.counts.get(row.start) ?? 0) + row.value)
      group.totals += row.value
      groups.set(key, group)
    }
  }

  return {
    start: query.start,
    end: query.end,
    intervalSeconds: query.intervalSeconds,
    intervals,
    groups: [...groups.values()].map((group) => ({
      outcome: group.outcome,
      reason: group.reason,
      projectId: group.projectId,
      series: intervals.map((interval) => group.counts.get(interval) ?? 0),
      totals: group.totals,
    })),
  } satisfies UsageSeries
})

export const usage = Effect.fn("outcomes.usage")(function* (
  db: Queryable,
  projectId: ProjectId,
  window: UsageWindow,
) {
  const series = yield* usageSeries(db, {
    projectIds: [projectId],
    start: window.start,
    end: window.end,
    intervalSeconds: window.bucketSeconds,
    groupBy: ["outcome"],
  })
  const buckets = new Map<number, MutableBucket>()
  for (const interval of series.intervals) buckets.set(interval, emptyBucket(interval))
  for (const group of series.groups) {
    const counted = USAGE_OUTCOME_VALUES.find((outcome) => Option.contains(group.outcome, outcome))
    if (counted === undefined) continue
    series.intervals.forEach((interval, index) => {
      const bucket = buckets.get(interval) ?? emptyBucket(interval)
      bucket[counted] += group.series[index] ?? 0
      buckets.set(interval, bucket)
    })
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
    series: Effect.fn("OutcomeStore.series")(function* (query) {
      return yield* usageSeries(yield* Db, query)
    }),
    prune: Effect.fn("OutcomeStore.prune")(function* (before) {
      return yield* pruneOutcomes(yield* Db, before)
    }),
  }),
)
