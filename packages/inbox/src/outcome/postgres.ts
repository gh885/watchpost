import { Db, atDatabase, deleteInBatches, epochIntervals, toDate } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import {
  USAGE_OUTCOME_VALUES,
  expandDataCategories,
  normalizeDataCategory,
  outcomeBucketOf,
  type DataCategory,
  type Outcome,
  type UsageBucket,
} from "./model.ts"
import {
  OutcomeStore,
  type OutcomeBucketDelta,
  type UsageSeries,
  type UsageSeriesQuery,
} from "./service.ts"
import { ingestOutcomes } from "./tables.ts"

const UPSERT_BATCH_SIZE = 500
const decodeProjectId = Schema.decodeUnknownOption(ProjectIdSchema)

type MutableGroup = {
  category: Option.Option<DataCategory>
  outcome: Option.Option<Outcome>
  reason: Option.Option<string>
  projectId: Option.Option<ProjectId>
  counts: Map<number, number>
  totals: number
}

type AggregatedRow = {
  readonly key: string
  readonly projectId: ProjectId
  readonly bucket: number
  readonly category: DataCategory
  readonly outcome: Outcome
  readonly reason: string
  quantity: number
}

const aggregateDeltas = (deltas: readonly OutcomeBucketDelta[]): readonly AggregatedRow[] => {
  const merged = new Map<string, AggregatedRow>()
  for (const delta of deltas) {
    if (delta.quantity <= 0) continue
    const bucket = outcomeBucketOf(delta.bucket)
    const reason = Option.getOrElse(delta.reason, () => "")
    const key = `${delta.projectId}\u0000${String(bucket)}\u0000${delta.category}\u0000${delta.outcome}\u0000${reason}`
    const existing = merged.get(key)
    if (existing !== undefined) {
      existing.quantity += delta.quantity
    } else {
      merged.set(key, {
        key,
        projectId: delta.projectId,
        bucket,
        category: delta.category,
        outcome: delta.outcome,
        reason,
        quantity: delta.quantity,
      })
    }
  }
  return [...merged.values()].toSorted((left, right) =>
    left.key < right.key ? -1 : left.key > right.key ? 1 : 0,
  )
}

const recordDeltas = Effect.fn("OutcomeStore.recordDeltas")(function* (
  deltas: readonly OutcomeBucketDelta[],
) {
  const rows = aggregateDeltas(deltas)
  if (rows.length === 0) return
  const db = yield* Db
  for (let offset = 0; offset < rows.length; offset += UPSERT_BATCH_SIZE) {
    const batch = rows.slice(offset, offset + UPSERT_BATCH_SIZE)
    yield* db
      .insert(ingestOutcomes)
      .values(
        batch.map((row) => ({
          projectId: row.projectId,
          bucket: toDate(row.bucket),
          category: row.category,
          outcome: row.outcome,
          reason: row.reason,
          quantity: row.quantity,
        })),
      )
      .onConflictDoUpdate({
        target: [
          ingestOutcomes.projectId,
          ingestOutcomes.bucket,
          ingestOutcomes.category,
          ingestOutcomes.outcome,
          ingestOutcomes.reason,
        ],
        set: {
          quantity: sql`${ingestOutcomes.quantity} + excluded.quantity`,
        },
      })
      .pipe(atDatabase)
  }
})

const series = Effect.fn("OutcomeStore.series")(function* (query: UsageSeriesQuery) {
  const intervals = epochIntervals(query.start, query.end, query.intervalSeconds)
  const groups = new Map<string, MutableGroup>()
  if (query.projectIds.length > 0 && intervals.length > 0) {
    const bucket = sql`date_bin(make_interval(secs => ${query.intervalSeconds}), ${ingestOutcomes.bucket}, to_timestamp(0))`
    const expandedCategories = expandDataCategories(query.categories)
    const conditions = [
      inArray(ingestOutcomes.projectId, [...query.projectIds]),
      gte(ingestOutcomes.bucket, toDate(query.start)),
      lt(ingestOutcomes.bucket, toDate(query.end)),
    ]
    if (expandedCategories.length > 0) {
      conditions.push(inArray(ingestOutcomes.category, [...expandedCategories]))
    }
    const rows = yield* (yield* Db)
      .select({
        start: sql<number>`extract(epoch from ${bucket})::double precision`.mapWith(Number),
        projectId: ingestOutcomes.projectId,
        category: ingestOutcomes.category,
        outcome: ingestOutcomes.outcome,
        reason: ingestOutcomes.reason,
        value: sql<number>`coalesce(sum(${ingestOutcomes.quantity}), 0)::double precision`.mapWith(
          Number,
        ),
      })
      .from(ingestOutcomes)
      .where(and(...conditions))
      .groupBy(
        sql`1`,
        ingestOutcomes.projectId,
        ingestOutcomes.category,
        ingestOutcomes.outcome,
        ingestOutcomes.reason,
      )
      .orderBy(asc(sql`1`))
      .pipe(atDatabase)

    const hasCategory = query.groupBy.includes("category")
    const hasOutcome = query.groupBy.includes("outcome")
    const hasReason = query.groupBy.includes("reason")
    const hasProject = query.groupBy.includes("project")
    for (const row of rows) {
      const normalizedCategory = normalizeDataCategory(row.category)
      const key = query.groupBy
        .map((dim) =>
          dim === "project"
            ? row.projectId
            : dim === "category"
              ? normalizedCategory
              : dim === "outcome"
                ? row.outcome
                : row.reason,
        )
        .join("\u0000")
      let group = groups.get(key)
      if (group === undefined) {
        group = {
          category: hasCategory ? Option.some(normalizedCategory) : Option.none(),
          outcome: hasOutcome ? Option.some(row.outcome) : Option.none(),
          reason: hasReason && row.reason.length > 0 ? Option.some(row.reason) : Option.none(),
          projectId: hasProject ? decodeProjectId(row.projectId) : Option.none(),
          counts: new Map<number, number>(),
          totals: 0,
        }
        groups.set(key, group)
      }
      group.counts.set(row.start, (group.counts.get(row.start) ?? 0) + row.value)
      group.totals += row.value
    }
  }

  return {
    start: query.start,
    end: query.end,
    intervalSeconds: query.intervalSeconds,
    intervals,
    groups: [...groups.values()].map((group) => ({
      category: group.category,
      outcome: group.outcome,
      reason: group.reason,
      projectId: group.projectId,
      series: intervals.map((interval) => group.counts.get(interval) ?? 0),
      totals: group.totals,
    })),
  } satisfies UsageSeries
})

export const outcomeStoreLayer = Layer.succeed(
  OutcomeStore,
  OutcomeStore.of({
    record: Effect.fn("OutcomeStore.record")(function* (projectId, receivedAt, outcomes) {
      if (outcomes.length === 0) return
      const bucket = outcomeBucketOf(receivedAt)
      yield* recordDeltas(
        outcomes.map((outcome) => ({
          projectId,
          bucket,
          category: outcome.category,
          outcome: outcome.outcome,
          reason: outcome.reason,
          quantity: outcome.quantity,
        })),
      )
    }),
    recordDeltas,
    acceptedCount: Effect.fn("OutcomeStore.acceptedCount")(
      function* (projectId, start, end, category) {
        const conditions = [
          eq(ingestOutcomes.projectId, projectId),
          eq(ingestOutcomes.outcome, "accepted"),
          gte(ingestOutcomes.bucket, toDate(start)),
          lt(ingestOutcomes.bucket, toDate(end)),
        ]
        if (Option.isSome(category)) {
          conditions.push(
            inArray(ingestOutcomes.category, [...expandDataCategories([category.value])]),
          )
        }
        const [row] = yield* (yield* Db)
          .select({
            value:
              sql<number>`coalesce(sum(${ingestOutcomes.quantity}), 0)::double precision`.mapWith(
                Number,
              ),
          })
          .from(ingestOutcomes)
          .where(and(...conditions))
          .pipe(atDatabase)
        return row?.value ?? 0
      },
    ),
    usage: Effect.fn("OutcomeStore.usage")(function* (projectId, window) {
      const result = yield* series({
        projectIds: [projectId],
        start: window.start,
        end: window.end,
        intervalSeconds: window.bucketSeconds,
        groupBy: ["outcome"],
        categories: Option.isSome(window.category) ? [window.category.value] : [],
      })
      const buckets = result.intervals.map((start) => ({
        start,
        accepted: 0,
        rate_limited: 0,
        invalid: 0,
        client_discard: 0,
      }))
      for (const group of result.groups) {
        const outcome = USAGE_OUTCOME_VALUES.find((value) => Option.contains(group.outcome, value))
        if (outcome === undefined) continue
        for (const [index, bucket] of buckets.entries()) bucket[outcome] += group.series[index] ?? 0
      }
      return buckets satisfies UsageBucket[]
    }),
    series,
    prune: Effect.fn("OutcomeStore.prune")(function* (before, batchSize = 1000) {
      return yield* deleteInBatches(
        yield* Db,
        ingestOutcomes,
        lt(ingestOutcomes.bucket, before),
        batchSize,
      )
    }),
  }),
)
