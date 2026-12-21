import { Db, atDatabase, deleteInBatches, epochIntervals, toDate } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { USAGE_OUTCOME_VALUES, type UsageBucket } from "@watchpost/wire"
import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import {
  expandDataCategories,
  normalizeDataCategory,
  type DataCategory,
  type Outcome,
} from "./model.ts"
import { OutcomeStore, type UsageSeries, type UsageSeriesQuery } from "./service.ts"
import { ingestOutcomes } from "./tables.ts"

const decodeProjectId = Schema.decodeUnknownOption(ProjectIdSchema)

type MutableGroup = {
  category: Option.Option<DataCategory>
  outcome: Option.Option<Outcome>
  reason: Option.Option<string>
  projectId: Option.Option<ProjectId>
  counts: Map<number, number>
  totals: number
}

const series = Effect.fn("OutcomeStore.series")(function* (query: UsageSeriesQuery) {
  const intervals = epochIntervals(query.start, query.end, query.intervalSeconds)
  const groups = new Map<string, MutableGroup>()
  if (query.projectIds.length > 0 && intervals.length > 0) {
    const bucket = sql`date_bin(make_interval(secs => ${query.intervalSeconds}), ${ingestOutcomes.receivedAt}, to_timestamp(0))`
    const expandedCategories = expandDataCategories(query.categories)
    const conditions = [
      inArray(ingestOutcomes.projectId, [...query.projectIds]),
      gte(ingestOutcomes.receivedAt, toDate(query.start)),
      lt(ingestOutcomes.receivedAt, toDate(query.end)),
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
                : (row.reason ?? ""),
        )
        .join("\u0000")
      let group = groups.get(key)
      if (group === undefined) {
        group = {
          category: hasCategory ? Option.some(normalizedCategory) : Option.none(),
          outcome: hasOutcome ? Option.some(row.outcome) : Option.none(),
          reason: hasReason ? Option.fromNullishOr(row.reason) : Option.none(),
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
      const db = yield* Db
      const timestamp = toDate(receivedAt)
      for (let offset = 0; offset < outcomes.length; offset += 500) {
        const batch = outcomes.slice(offset, offset + 500)
        yield* db
          .insert(ingestOutcomes)
          .values(
            batch.map((outcome) => ({
              projectId,
              eventId: Option.getOrNull(outcome.eventId),
              category: outcome.category,
              outcome: outcome.outcome,
              reason: Option.getOrNull(outcome.reason),
              quantity: outcome.quantity,
              receivedAt: timestamp,
            })),
          )
          .pipe(atDatabase)
      }
    }),
    acceptedCount: Effect.fn("OutcomeStore.acceptedCount")(
      function* (projectId, start, end, category) {
        const conditions = [
          eq(ingestOutcomes.projectId, projectId),
          eq(ingestOutcomes.outcome, "accepted"),
          gte(ingestOutcomes.receivedAt, toDate(start)),
          lt(ingestOutcomes.receivedAt, toDate(end)),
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
        lt(ingestOutcomes.receivedAt, before),
        batchSize,
      )
    }),
  }),
)
