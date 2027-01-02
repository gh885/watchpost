import { Db, atDatabase, decodeRows, epochOf } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import { projectIdsCondition, sliceOffsetPage, textSearchSql, windowConditions } from "./filters.ts"
import { buildTraceBreakdowns, selectRootSpan, type TraceSpanLite } from "./metrics.ts"
import { TraceSpanSchema, TraceSummaryItemSchema, type TraceId } from "./model.ts"
import { spans } from "./schema.ts"
import type { ListTracesQuery } from "./trace-store.ts"

const decodeTraceSummaries = decodeRows(TraceSummaryItemSchema)
const decodeTraceSpans = decodeRows(TraceSpanSchema)

const collectProjects = (
  root: Option.Option<TraceSpanLite>,
  traceSpans: readonly TraceSpanLite[],
): readonly string[] => {
  const projects: string[] = []
  const seen = new Set<string>()
  if (Option.isSome(root)) {
    projects.push(root.value.projectId)
    seen.add(root.value.projectId)
  }
  for (const span of traceSpans) {
    if (!seen.has(span.projectId)) {
      seen.add(span.projectId)
      projects.push(span.projectId)
    }
  }
  return projects
}

const buildTraceEntry = (
  traceId: string,
  traceSpans: readonly TraceSpanLite[],
  breakdownSlices: number,
) => {
  let startTimestamp = traceSpans[0]?.startTimestamp ?? 0
  let endTimestamp = traceSpans[0]?.endTimestamp ?? 0
  for (const span of traceSpans) {
    if (span.startTimestamp < startTimestamp) startTimestamp = span.startTimestamp
    if (span.endTimestamp > endTimestamp) endTimestamp = span.endTimestamp
  }
  const root = selectRootSpan(traceSpans)
  const rootSpanId = Option.map(root, (span) => span.spanId)
  const name = Option.flatMap(root, (span) => Option.orElse(span.description, () => span.op))
  const op = Option.flatMap(root, (span) => span.op)
  const status = Option.flatMap(root, (span) => span.status)
  const release = Option.flatMap(root, (span) => span.release)
  const environment = Option.flatMap(root, (span) => span.environment)
  const rootDurationMs = Option.map(root, (span) =>
    Math.max(0, (span.endTimestamp - span.startTimestamp) * 1000),
  )
  const breakdowns = buildTraceBreakdowns(
    traceSpans,
    startTimestamp,
    endTimestamp,
    breakdownSlices,
    rootSpanId,
  )

  return {
    trace_id: traceId,
    projects: collectProjects(root, traceSpans),
    name: Option.getOrNull(name),
    op: Option.getOrNull(op),
    status: Option.getOrNull(status),
    start_timestamp: startTimestamp,
    end_timestamp: endTimestamp,
    duration_ms: Math.max(0, (endTimestamp - startTimestamp) * 1000),
    root_duration_ms: Option.getOrNull(rootDurationMs),
    span_count: traceSpans.length,
    error_count: 0,
    release: Option.getOrNull(release),
    environment: Option.getOrNull(environment),
    breakdowns: breakdowns.map((item) => ({
      op: Option.getOrNull(item.op),
      is_root: item.is_root,
      slice_start: item.slice_start,
      slice_end: item.slice_end,
      slice_width: item.slice_width,
      duration_ms: item.duration_ms,
    })),
  }
}

export const listTracesQuery = Effect.fn("TraceStore.listTraces")(function* (
  query: ListTracesQuery,
) {
  if (query.filterProjectIds.length === 0 || query.scopeProjectIds.length === 0) {
    return { items: [], nextOffset: Option.none() }
  }
  const db = yield* Db
  const orderFn = query.direction === "asc" ? asc : desc
  const candidateRows = yield* db
    .select({
      traceId: spans.traceId,
    })
    .from(spans)
    .where(
      and(...windowConditions(query.filterProjectIds, query, false), textSearchSql(query.query)),
    )
    .groupBy(spans.traceId)
    .orderBy(orderFn(sql`min(${spans.startTimestamp})`), orderFn(spans.traceId))
    .limit(query.limit + 1)
    .offset(query.offset)
    .pipe(atDatabase)

  const page = sliceOffsetPage(candidateRows, query.limit, query.offset)
  if (page.items.length === 0) {
    return { items: [], nextOffset: page.nextOffset }
  }

  const traceIds = page.items.map((row) => row.traceId)
  const detailRows = yield* db
    .select({
      projectId: spans.projectId,
      traceId: spans.traceId,
      spanId: spans.spanId,
      parentSpanId: spans.parentSpanId,
      isTransaction: spans.isTransaction,
      op: spans.op,
      description: spans.description,
      status: spans.status,
      startTimestamp: epochOf(spans.startTimestamp),
      endTimestamp: epochOf(spans.endTimestamp),
      release: spans.release,
      environment: spans.environment,
    })
    .from(spans)
    .where(and(projectIdsCondition(query.scopeProjectIds), inArray(spans.traceId, traceIds)))
    .orderBy(asc(spans.startTimestamp), asc(spans.spanId), asc(spans.projectId))
    .pipe(atDatabase)

  const spansByTrace = Map.groupBy(
    detailRows.map((row) => {
      const span: TraceSpanLite = {
        projectId: row.projectId,
        spanId: row.spanId,
        parentSpanId: Option.fromNullOr(row.parentSpanId),
        isTransaction: row.isTransaction,
        op: Option.fromNullOr(row.op),
        description: Option.fromNullOr(row.description),
        status: Option.fromNullOr(row.status),
        startTimestamp: row.startTimestamp,
        endTimestamp: row.endTimestamp,
        release: Option.fromNullOr(row.release),
        environment: Option.fromNullOr(row.environment),
      }
      return { traceId: row.traceId, span }
    }),
    (entry) => entry.traceId,
  )

  const encoded = traceIds.flatMap((traceId) => {
    const traceSpans = spansByTrace.get(traceId)?.map((entry) => entry.span)
    if (traceSpans === undefined || traceSpans.length === 0) return []
    return [buildTraceEntry(traceId, traceSpans, query.breakdownSlices)]
  })

  return { items: yield* decodeTraceSummaries(encoded), nextOffset: page.nextOffset }
})

export const getTrace = Effect.fn("TraceStore.getTrace")(function* (
  projectIds: readonly ProjectId[],
  traceId: TraceId,
) {
  if (projectIds.length === 0) return []
  const db = yield* Db
  const rows = yield* db
    .select({
      project_id: spans.projectId,
      span_id: spans.spanId,
      parent_span_id: spans.parentSpanId,
      transaction_event_id: spans.transactionEventId,
      is_transaction: spans.isTransaction,
      op: spans.op,
      description: spans.description,
      start_timestamp: epochOf(spans.startTimestamp),
      end_timestamp: epochOf(spans.endTimestamp),
      status: spans.status,
      tags: spans.tags,
      measurements: spans.measurements,
      release: spans.release,
      environment: spans.environment,
    })
    .from(spans)
    .where(and(projectIdsCondition(projectIds), eq(spans.traceId, traceId)))
    .orderBy(asc(spans.startTimestamp), asc(spans.spanId), asc(spans.projectId))
    .pipe(atDatabase)
  if (rows.length === 0) return []
  return yield* decodeTraceSpans(rows)
})
