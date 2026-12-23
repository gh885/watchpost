import { TraceErrorSchema } from "@watchpost/eventstore"
import { OrganizationIdSchema, ProjectIdSchema } from "@watchpost/projects"
import {
  SortDirectionSchema,
  TraceIdSchema,
  TraceSpanSchema,
  TraceSummaryItemSchema,
  TransactionEventItemSchema,
  TransactionEventSortSchema,
  TransactionSortSchema,
  TransactionStatsSchema,
  TransactionSummaryItemSchema,
} from "@watchpost/traces"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization, STANDARD_ERRORS } from "../authorization.ts"
import { eventFilterFields, validEventRange } from "../schema/filters.ts"
import {
  IntervalSecondsSchema,
  MAX_PROJECT_FILTER,
  PageLimitSchema,
  PageOffsetSchema,
} from "../schema/pagination.ts"
import { ProjectParamsSchema, projectParams } from "../schema/params.ts"

const MAX_TRACE_BREAKDOWN_SLICES = 100

const TraceParamsSchema = projectParams({ traceId: TraceIdSchema })
const OrganizationParamsSchema = Schema.Struct({ organizationId: OrganizationIdSchema })
const OrganizationTraceParamsSchema = Schema.Struct({
  organizationId: OrganizationIdSchema,
  traceId: TraceIdSchema,
})

const NextOffsetSchema = Schema.OptionFromNullOr(PageOffsetSchema)
const BreakdownSlicesSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: MAX_TRACE_BREAKDOWN_SLICES }),
)

const offsetPageFields = {
  limit: Schema.optionalKey(PageLimitSchema),
  offset: Schema.optionalKey(PageOffsetSchema),
}

const listTracesQueryFields = {
  ...eventFilterFields,
  op: Schema.optionalKey(Schema.String),
  query: Schema.optionalKey(Schema.String),
  direction: Schema.optionalKey(SortDirectionSchema),
  breakdownSlices: Schema.optionalKey(BreakdownSlicesSchema),
  ...offsetPageFields,
}

const TracesPageResponseSchema = Schema.Struct({
  traces: Schema.Array(TraceSummaryItemSchema),
  nextOffset: NextOffsetSchema,
})

export const TraceResponseSchema = Schema.Struct({
  trace_id: TraceIdSchema,
  spans: Schema.Array(TraceSpanSchema),
  errors: Schema.Array(TraceErrorSchema),
})
export type TraceResponse = typeof TraceResponseSchema.Type

export const tracesGroup = HttpApiGroup.make("traces")
  .add(
    HttpApiEndpoint.get("listTraces", "/traces", {
      params: ProjectParamsSchema,
      query: Schema.Struct(listTracesQueryFields).check(validEventRange),
      success: TracesPageResponseSchema,
    }),
    HttpApiEndpoint.get("getTrace", "/traces/:traceId", {
      params: TraceParamsSchema,
      success: TraceResponseSchema,
    }),
    HttpApiEndpoint.get("listTransactions", "/transactions", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        ...eventFilterFields,
        op: Schema.optionalKey(Schema.String),
        query: Schema.optionalKey(Schema.String),
        sort: Schema.optionalKey(TransactionSortSchema),
        direction: Schema.optionalKey(SortDirectionSchema),
        ...offsetPageFields,
      }).check(validEventRange),
      success: Schema.Struct({
        transactions: Schema.Array(TransactionSummaryItemSchema),
        nextOffset: NextOffsetSchema,
      }),
    }),
    HttpApiEndpoint.get("getTransactionStats", "/transactions/summary", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        ...eventFilterFields,
        transaction: Schema.optionalKey(Schema.String),
        op: Schema.optionalKey(Schema.String),
        intervalSeconds: Schema.optionalKey(IntervalSecondsSchema),
      }).check(validEventRange),
      success: TransactionStatsSchema,
    }),
    HttpApiEndpoint.get("listTransactionEvents", "/transactions/events", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        ...eventFilterFields,
        transaction: Schema.optionalKey(Schema.String),
        op: Schema.optionalKey(Schema.String),
        status: Schema.optionalKey(Schema.String),
        sort: Schema.optionalKey(TransactionEventSortSchema),
        direction: Schema.optionalKey(SortDirectionSchema),
        ...offsetPageFields,
      }).check(validEventRange),
      success: Schema.Struct({
        events: Schema.Array(TransactionEventItemSchema),
        nextOffset: NextOffsetSchema,
      }),
    }),
  )
  .prefix("/api/:projectId")
  .middleware(Authorization)
  .add(
    HttpApiEndpoint.get("listOrganizationTraces", "/api/organizations/:organizationId/traces", {
      params: OrganizationParamsSchema,
      query: Schema.Struct({
        ...listTracesQueryFields,
        projectIds: Schema.optionalKey(
          Schema.Array(ProjectIdSchema).check(Schema.isMaxLength(MAX_PROJECT_FILTER)),
        ),
      }).check(validEventRange),
      success: TracesPageResponseSchema,
      error: STANDARD_ERRORS,
    }),
    HttpApiEndpoint.get(
      "getOrganizationTrace",
      "/api/organizations/:organizationId/traces/:traceId",
      {
        params: OrganizationTraceParamsSchema,
        success: TraceResponseSchema,
        error: STANDARD_ERRORS,
      },
    ),
  )
