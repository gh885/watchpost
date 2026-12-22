import {
  SortDirectionSchema,
  SpanIdSchema,
  TransactionEventSortSchema,
  TransactionSortSchema,
  type SortDirection,
} from "@watchpost/contract"
import { Schema, SchemaGetter } from "effect"

import { resolveRangeWindow } from "#/shared/lib/format.ts"
import { compact } from "#/shared/lib/object.ts"
import {
  NonEmptyStringSchema,
  ProjectIdParamSchema,
  TimestampParamSchema,
  createSearchParser,
  type SearchPatch,
} from "#/shared/router/search.ts"

export const TRACE_RANGE_VALUES = ["1h", "24h", "7d", "14d", "30d", "custom"] as const
const TraceRangeSchema = Schema.Literals(TRACE_RANGE_VALUES)
export type TraceRange = typeof TraceRangeSchema.Type

const DEFAULT_TRACE_RANGE: TraceRange = "14d"

const MAX_OFFSET = 1_000_000

const OffsetParamSchema = Schema.Union([Schema.Finite, Schema.FiniteFromString])
  .check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(MAX_OFFSET))
  .pipe(
    Schema.decode({
      decode: SchemaGetter.transform(Math.floor),
      encode: SchemaGetter.transform((value: number) => value),
    }),
  )

const TraceBaseFields = {
  projectId: Schema.optionalKey(ProjectIdParamSchema),
  environment: Schema.optionalKey(NonEmptyStringSchema),
  release: Schema.optionalKey(NonEmptyStringSchema),
  range: Schema.optionalKey(TraceRangeSchema),
  start: Schema.optionalKey(TimestampParamSchema),
  end: Schema.optionalKey(TimestampParamSchema),
}

const PerformanceSearchSchema = Schema.Struct({
  ...TraceBaseFields,
  query: Schema.optionalKey(Schema.String),
  op: Schema.optionalKey(NonEmptyStringSchema),
  sort: Schema.optionalKey(TransactionSortSchema),
  direction: Schema.optionalKey(SortDirectionSchema),
  offset: Schema.optionalKey(OffsetParamSchema),
})

export type PerformanceSearch = typeof PerformanceSearchSchema.Type
export type PerformanceSearchPatch = SearchPatch<PerformanceSearch>

const TracesSearchSchema = Schema.Struct({
  ...TraceBaseFields,
  scope: Schema.optionalKey(Schema.Literals(["all"])),
  query: Schema.optionalKey(Schema.String),
  op: Schema.optionalKey(NonEmptyStringSchema),
  direction: Schema.optionalKey(SortDirectionSchema),
  offset: Schema.optionalKey(OffsetParamSchema),
})

export type TracesSearch = typeof TracesSearchSchema.Type
export type TracesSearchPatch = SearchPatch<TracesSearch>

const TransactionSummarySearchSchema = Schema.Struct({
  ...TraceBaseFields,
  transaction: Schema.optionalKey(NonEmptyStringSchema),
  tab: Schema.optionalKey(Schema.Literals(["overview", "events"])),
  status: Schema.optionalKey(NonEmptyStringSchema),
  sort: Schema.optionalKey(TransactionEventSortSchema),
  direction: Schema.optionalKey(SortDirectionSchema),
  offset: Schema.optionalKey(OffsetParamSchema),
})

export type TransactionSummarySearch = typeof TransactionSummarySearchSchema.Type
export type TransactionSummarySearchPatch = SearchPatch<TransactionSummarySearch>
export type TransactionSummaryTab = "overview" | "events"

const TraceDetailSearchSchema = Schema.Struct({
  projectId: Schema.optionalKey(ProjectIdParamSchema),
  spanId: Schema.optionalKey(SpanIdSchema),
})

export const parsePerformanceSearch = createSearchParser(PerformanceSearchSchema)
export const parseTracesSearch = createSearchParser(TracesSearchSchema)
export const parseTransactionSummarySearch = createSearchParser(TransactionSummarySearchSchema)
export const parseTraceDetailSearch = createSearchParser(TraceDetailSearchSchema)

export type TraceWindowSearch = {
  readonly range?: TraceRange | undefined
  readonly start?: number | undefined
  readonly end?: number | undefined
}

export type TraceWindowFiltersInput = TraceWindowSearch & {
  readonly environment?: string | undefined
  readonly release?: string | undefined
  readonly op?: string | undefined
}

const traceWindow = (
  search: TraceWindowSearch,
  now: Date = new Date(),
): { readonly start: number; readonly end: number } => {
  if (search.range === "custom" && search.start !== undefined && search.end !== undefined) {
    return { start: search.start, end: search.end }
  }
  const end = Math.floor(now.getTime() / 1000)
  const range =
    search.range === undefined || search.range === "custom" ? DEFAULT_TRACE_RANGE : search.range
  const start = resolveRangeWindow(range, undefined, undefined, now).start ?? end
  return { start, end }
}

export const traceWindowFilters = (search: TraceWindowFiltersInput, now: number) => {
  const window = traceWindow(search, new Date(now * 1000))
  return compact({
    environment: search.environment,
    release: search.release,
    op: search.op,
    ...window,
  })
}

export const traceWindowDeps = (
  search: TraceWindowSearch & {
    readonly environment?: string | undefined
    readonly release?: string | undefined
  },
) => ({
  environment: search.environment,
  release: search.release,
  range: search.range,
  start: search.start,
  end: search.end,
})

export const tracePagingDeps = (search: {
  readonly direction?: SortDirection | undefined
  readonly offset?: number | undefined
}) => ({
  direction: search.direction,
  offset: search.offset,
})
