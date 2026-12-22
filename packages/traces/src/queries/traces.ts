import { Db, atDatabase, decodeRows, epochOf } from "@watchpost/postgres"
import { and, asc, desc, inArray, sql } from "drizzle-orm"
import { Effect, Option } from "effect"

import { buildTraceBreakdowns, selectRootSpan, type TraceSpanLite } from "../metrics.ts"
import { TraceSummaryItemSchema } from "../model.ts"
import type { ListTracesQuery } from "../service.ts"
import { spans } from "../tables.ts"
import { projectIdsCondition, sliceOffsetPage, textSearchSql, windowConditions } from "./shared.ts"

const decodeTraceSummaries = decodeRows(TraceSummaryItemSchema)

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

  const spansByTrace = new Map<string, TraceSpanLite[]>()
  for (const row of detailRows) {
    const lite: TraceSpanLite = {
      projectId: row.projectId,
      spanId: row.spanId,
      parentSpanId: Option.fromNullishOr(row.parentSpanId),
      isTransaction: row.isTransaction,
      op: Option.fromNullishOr(row.op),
      description: Option.fromNullishOr(row.description),
      status: Option.fromNullishOr(row.status),
      startTimestamp: row.startTimestamp,
      endTimestamp: row.endTimestamp,
      release: Option.fromNullishOr(row.release),
      environment: Option.fromNullishOr(row.environment),
    }
    const list = spansByTrace.get(row.traceId)
    if (list === undefined) {
      spansByTrace.set(row.traceId, [lite])
    } else {
      list.push(lite)
    }
  }

  const encoded = traceIds.flatMap((traceId) => {
    const traceSpans = spansByTrace.get(traceId)
    if (traceSpans === undefined || traceSpans.length === 0) return []
    return [buildTraceEntry(traceId, traceSpans, query.breakdownSlices)]
  })

  return { items: yield* decodeTraceSummaries(encoded), nextOffset: page.nextOffset }
})
