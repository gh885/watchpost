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
  searchParamWithDefault,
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

export const PERFORMANCE_SEARCH_DEFAULTS = {
  range: DEFAULT_TRACE_RANGE,
  sort: "count",
  direction: "desc",
  offset: 0,
} as const

export const TRACES_SEARCH_DEFAULTS = {
  range: DEFAULT_TRACE_RANGE,
  direction: "desc",
  offset: 0,
} as const

export const SUMMARY_SEARCH_DEFAULTS = {
  tab: "overview",
  range: DEFAULT_TRACE_RANGE,
  sort: "timestamp",
  direction: "desc",
  offset: 0,
} as const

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
  sort: searchParamWithDefault(TransactionSortSchema, PERFORMANCE_SEARCH_DEFAULTS.sort),
  direction: searchParamWithDefault(SortDirectionSchema, PERFORMANCE_SEARCH_DEFAULTS.direction),
  offset: searchParamWithDefault(OffsetParamSchema, PERFORMANCE_SEARCH_DEFAULTS.offset),
  range: searchParamWithDefault(TraceRangeSchema, PERFORMANCE_SEARCH_DEFAULTS.range),
})

const TracesSearchSchema = Schema.Struct({
  ...TraceBaseFields,
  scope: Schema.optionalKey(Schema.Literals(["all"])),
  query: Schema.optionalKey(Schema.String),
  direction: searchParamWithDefault(SortDirectionSchema, TRACES_SEARCH_DEFAULTS.direction),
  offset: searchParamWithDefault(OffsetParamSchema, TRACES_SEARCH_DEFAULTS.offset),
  range: searchParamWithDefault(TraceRangeSchema, TRACES_SEARCH_DEFAULTS.range),
})

const TransactionSummarySearchSchema = Schema.Struct({
  ...Struct.omit(TraceBaseFields, ["op"]),
  transaction: Schema.optionalKey(NonEmptyStringSchema),
  tab: searchParamWithDefault(Schema.Literals(["overview", "events"]), SUMMARY_SEARCH_DEFAULTS.tab),
  status: Schema.optionalKey(NonEmptyStringSchema),
  sort: searchParamWithDefault(TransactionEventSortSchema, SUMMARY_SEARCH_DEFAULTS.sort),
  direction: searchParamWithDefault(SortDirectionSchema, SUMMARY_SEARCH_DEFAULTS.direction),
  offset: searchParamWithDefault(OffsetParamSchema, SUMMARY_SEARCH_DEFAULTS.offset),
  range: searchParamWithDefault(TraceRangeSchema, SUMMARY_SEARCH_DEFAULTS.range),
})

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

export type PerformanceSearch = ReturnType<typeof parsePerformanceSearch>
export type TracesSearch = ReturnType<typeof parseTracesSearch>
export type TracesSearchPatch = SearchPatch<TracesSearch>
export type TransactionSummarySearch = ReturnType<typeof parseTransactionSummarySearch>

export type TraceWindowFiltersInput = {
  readonly range: TraceRange
  readonly start?: number | undefined
  readonly end?: number | undefined
  readonly environment?: string | undefined
  readonly release?: string | undefined
  readonly op?: string | undefined
  readonly pageEnd?: number | undefined
}

const traceWindow = (
  search: TraceWindowFiltersInput,
  now: Date = new Date(),
): { readonly start: number; readonly end: number } => {
  const end = Math.floor(dateToEpochSeconds(now))
  const window = resolveRangeWindow(search.range, search.start, search.end, now)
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

export const tracePagingDeps = (search: Pick<PerformanceSearch, "direction" | "offset">) => ({
  direction: search.direction,
  offset: search.offset,
})
