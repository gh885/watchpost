import {
  ISSUE_RANGE_VALUES,
  MAX_PAGE_OFFSET,
  dateToEpochSeconds,
  epochSecondsToDate,
  SortDirectionSchema,
  SpanIdSchema,
  type ProjectId,
  type TraceSpan,
  TransactionEventSortSchema,
  TransactionSortSchema,
} from "@watchpost/contract"
import { Schema, Struct } from "effect"

import { resolveRangeWindow } from "#/shared/format.ts"
import { compact } from "#/shared/object.ts"
import {
  NonEmptyStringSchema,
  ProjectIdParamSchema,
  TimestampParamSchema,
  createSearchParser,
  type SearchPatch,
} from "#/shared/router/search.ts"

const TraceRangeSchema = Schema.Literals(ISSUE_RANGE_VALUES)
export type TraceRange = typeof TraceRangeSchema.Type

const DEFAULT_TRACE_RANGE: TraceRange = "14d"

const OffsetParamSchema = Schema.Union([Schema.Finite, Schema.FiniteFromString]).check(
  Schema.isInt(),
  Schema.isGreaterThanOrEqualTo(0),
  Schema.isLessThanOrEqualTo(MAX_PAGE_OFFSET),
)

const TraceBaseFields = {
  projectId: Schema.optionalKey(ProjectIdParamSchema),
  environment: Schema.optionalKey(NonEmptyStringSchema),
  release: Schema.optionalKey(NonEmptyStringSchema),
  op: Schema.optionalKey(NonEmptyStringSchema),
  range: Schema.optionalKey(TraceRangeSchema),
  pageEnd: Schema.optionalKey(TimestampParamSchema),
  start: Schema.optionalKey(TimestampParamSchema),
  end: Schema.optionalKey(TimestampParamSchema),
}

const PerformanceSearchSchema = Schema.Struct({
  ...TraceBaseFields,
  query: Schema.optionalKey(Schema.String),
  sort: Schema.optionalKey(TransactionSortSchema),
  direction: Schema.optionalKey(SortDirectionSchema),
  offset: Schema.optionalKey(OffsetParamSchema),
})

const TracesSearchSchema = Schema.Struct({
  ...TraceBaseFields,
  scope: Schema.optionalKey(Schema.Literals(["all"])),
  query: Schema.optionalKey(Schema.String),
  direction: Schema.optionalKey(SortDirectionSchema),
  offset: Schema.optionalKey(OffsetParamSchema),
})

export type TracesSearch = typeof TracesSearchSchema.Type
export type TracesSearchPatch = SearchPatch<TracesSearch>

const TransactionSummarySearchSchema = Schema.Struct({
  ...Struct.omit(TraceBaseFields, ["op"]),
  transaction: Schema.optionalKey(NonEmptyStringSchema),
  tab: Schema.optionalKey(Schema.Literals(["overview", "events"])),
  status: Schema.optionalKey(NonEmptyStringSchema),
  sort: Schema.optionalKey(TransactionEventSortSchema),
  direction: Schema.optionalKey(SortDirectionSchema),
  offset: Schema.optionalKey(OffsetParamSchema),
})

export type TransactionSummaryTab = NonNullable<(typeof TransactionSummarySearchSchema.Type)["tab"]>

const TraceDetailSearchSchema = Schema.Struct({
  projectId: Schema.optionalKey(ProjectIdParamSchema),
  spanId: Schema.optionalKey(SpanIdSchema),
  spanProjectId: Schema.optionalKey(ProjectIdParamSchema),
})

export const traceSpanSearch = (projectId: ProjectId, span: TraceSpan | undefined) =>
  compact({
    projectId,
    spanId: span?.span_id,
    spanProjectId: span?.project_id === projectId ? undefined : span?.project_id,
  })

export const parsePerformanceSearch = createSearchParser(PerformanceSearchSchema)
export const parseTracesSearch = createSearchParser(TracesSearchSchema)
export const parseTransactionSummarySearch = createSearchParser(TransactionSummarySearchSchema)
export const parseTraceDetailSearch = createSearchParser(TraceDetailSearchSchema)

export type TraceWindowSearch = SearchPatch<
  Pick<Schema.Struct.Type<typeof TraceBaseFields>, "range" | "start" | "end">
>

export type TraceWindowFiltersInput = SearchPatch<
  Pick<
    Schema.Struct.Type<typeof TraceBaseFields>,
    "range" | "start" | "end" | "environment" | "release" | "op" | "pageEnd"
  >
>

const traceWindow = (
  search: TraceWindowSearch,
  now: Date = new Date(),
): { readonly start: number; readonly end: number } => {
  const end = Math.floor(dateToEpochSeconds(now))
  const window = resolveRangeWindow(
    search.range ?? DEFAULT_TRACE_RANGE,
    search.start,
    search.end,
    now,
  )
  if (window.start !== undefined && window.end !== undefined) {
    return { start: window.start, end: window.end }
  }
  return { start: window.start ?? end, end }
}

export const traceWindowFilters = (search: TraceWindowFiltersInput, now: number) => {
  const window = traceWindow(search, epochSecondsToDate(search.pageEnd ?? now))
  return compact({
    environment: search.environment,
    release: search.release,
    op: search.op,
    ...window,
  })
}

export const traceWindowDeps = (search: Omit<TraceWindowFiltersInput, "op">) => ({
  environment: search.environment,
  release: search.release,
  range: search.range,
  pageEnd: search.pageEnd,
  start: search.start,
  end: search.end,
})

export const tracePagingDeps = (search: Pick<TracesSearchPatch, "direction" | "offset">) => ({
  direction: search.direction,
  offset: search.offset,
})
