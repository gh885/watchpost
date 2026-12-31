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
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

import { Authorization, RequiredScope, STANDARD_ERRORS } from "../authorization.ts"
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

const traceFilterFields = {
  ...eventFilterFields,
  op: Schema.optionalKey(Schema.String),
}

export type TraceFilterQuery = Schema.Struct.Type<typeof traceFilterFields>

const listTracesQueryFields = {
  ...traceFilterFields,
  query: Schema.optionalKey(Schema.String),
  direction: Schema.optionalKey(SortDirectionSchema),
  breakdownSlices: Schema.optionalKey(BreakdownSlicesSchema),
  ...offsetPageFields,
}

const TracesPageResponseSchema = Schema.Struct({
  traces: Schema.Array(TraceSummaryItemSchema),
  nextOffset: NextOffsetSchema,
}).annotate({
  identifier: "TracesPageResponse",
  title: "Trace 分页响应",
  description: "Trace 列表及其下一页偏移",
})

export const TraceResponseSchema = Schema.Struct({
  trace_id: TraceIdSchema,
  spans: Schema.Array(TraceSpanSchema),
  errors: Schema.Array(TraceErrorSchema),
}).annotate({
  identifier: "TraceResponse",
  title: "Trace 详情响应",
  description: "Trace 的 Span 与错误事件",
})
export type TraceResponse = typeof TraceResponseSchema.Type

export const tracesGroup = HttpApiGroup.make("traces")
  .add(
    HttpApiEndpoint.get("listTraces", "/traces", {
      params: ProjectParamsSchema,
      query: Schema.Struct(listTracesQueryFields).check(validEventRange),
      success: TracesPageResponseSchema,
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出项目的 Trace"),
    HttpApiEndpoint.get("getTrace", "/traces/:traceId", {
      params: TraceParamsSchema,
      success: TraceResponseSchema,
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "获取 Trace 详情"),
    HttpApiEndpoint.get("listTransactions", "/transactions", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        ...traceFilterFields,
        query: Schema.optionalKey(Schema.String),
        sort: Schema.optionalKey(TransactionSortSchema),
        direction: Schema.optionalKey(SortDirectionSchema),
        ...offsetPageFields,
      }).check(validEventRange),
      success: Schema.Struct({
        transactions: Schema.Array(TransactionSummaryItemSchema),
        nextOffset: NextOffsetSchema,
      }),
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出事务"),
    HttpApiEndpoint.get("getTransactionStats", "/transactions/summary", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        ...traceFilterFields,
        transaction: Schema.optionalKey(Schema.String),
        intervalSeconds: Schema.optionalKey(IntervalSecondsSchema),
      }).check(validEventRange),
      success: TransactionStatsSchema,
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "获取事务统计"),
    HttpApiEndpoint.get("listTransactionEvents", "/transactions/events", {
      params: ProjectParamsSchema,
      query: Schema.Struct({
        ...traceFilterFields,
        transaction: Schema.optionalKey(Schema.String),
        status: Schema.optionalKey(Schema.String),
        sort: Schema.optionalKey(TransactionEventSortSchema),
        direction: Schema.optionalKey(SortDirectionSchema),
        ...offsetPageFields,
      }).check(validEventRange),
      success: Schema.Struct({
        events: Schema.Array(TransactionEventItemSchema),
        nextOffset: NextOffsetSchema,
      }),
    })
      .annotate(RequiredScope, "event:read")
      .annotate(OpenApi.Summary, "列出事务事件"),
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
    }).annotate(OpenApi.Summary, "列出组织 Trace"),
    HttpApiEndpoint.get(
      "getOrganizationTrace",
      "/api/organizations/:organizationId/traces/:traceId",
      {
        params: OrganizationTraceParamsSchema,
        success: TraceResponseSchema,
        error: STANDARD_ERRORS,
      },
    ).annotate(OpenApi.Summary, "获取组织 Trace 详情"),
  )
  .annotate(OpenApi.Title, "Trace")
  .annotate(OpenApi.Description, "Trace、事务性能统计与事件查询")
