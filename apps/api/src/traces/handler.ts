import { api, type ProjectId } from "@watchpost/contract"
import { EventStore } from "@watchpost/eventstore/service"
import { NotFoundError } from "@watchpost/failure"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { DEFAULT_BREAKDOWN_SLICES } from "@watchpost/traces"
import { TraceStore } from "@watchpost/traces/service"
import { Duration, Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { readableOrganizationEventProjectIds } from "../auth/organization.ts"
import { requireProject } from "../auth/scopes.ts"
import { PageSize } from "../http/pagination.ts"

const DEFAULT_RANGE_SECONDS = Duration.toSeconds(Duration.days(1))

const traceWindow = Effect.fnUntraced(function* (query: {
  readonly start?: number
  readonly end?: number
  readonly environment?: string
  readonly release?: string
  readonly op?: string
}) {
  const now = yield* nowEpochSeconds
  const end = query.end ?? now
  const start = query.start ?? end - DEFAULT_RANGE_SECONDS
  return {
    now,
    filters: {
      start,
      end,
      environment: Option.fromUndefinedOr(query.environment),
      release: Option.fromUndefinedOr(query.release),
      op: Option.fromUndefinedOr(query.op),
    },
  }
})

export const tracesHandlers = HttpApiBuilder.group(api, "traces", (handlers) =>
  Effect.gen(function* () {
    const traces = yield* TraceStore
    const events = yield* EventStore
    const pageSize = yield* PageSize

    const loadTracePage = Effect.fnUntraced(function* (
      filterProjectIds: readonly ProjectId[],
      scopeProjectIds: readonly ProjectId[],
      query: {
        readonly start?: number
        readonly end?: number
        readonly environment?: string
        readonly release?: string
        readonly op?: string
        readonly query?: string
        readonly direction?: "asc" | "desc"
        readonly breakdownSlices?: number
        readonly limit?: number
        readonly offset?: number
      },
    ) {
      const { filters } = yield* traceWindow(query)
      const page = yield* traces.listTraces({
        ...filters,
        filterProjectIds,
        scopeProjectIds,
        query: Option.fromUndefinedOr(query.query),
        direction: query.direction ?? "desc",
        breakdownSlices: query.breakdownSlices ?? DEFAULT_BREAKDOWN_SLICES,
        limit: query.limit ?? pageSize,
        offset: query.offset ?? 0,
      })
      const errorCounts = yield* events.countByTraces(
        scopeProjectIds,
        page.items.map((item) => item.trace_id),
      )
      return {
        traces: page.items.map((item) => ({
          ...item,
          error_count: errorCounts[item.trace_id] ?? 0,
        })),
        nextOffset: page.nextOffset,
      }
    })

    const loadTraceDetail = Effect.fnUntraced(function* (
      projectIds: readonly ProjectId[],
      traceId: Parameters<typeof traces.getTrace>[1],
    ) {
      const spans = yield* traces.getTrace(projectIds, traceId)
      const errors = yield* events.listByTrace(projectIds, traceId)
      if (Option.isNone(spans) && errors.length === 0) {
        return yield* new NotFoundError({ detail: "Trace 不存在" })
      }
      return {
        trace_id: traceId,
        spans: Option.getOrElse(spans, () => []),
        errors,
      }
    })

    return handlers.handleAll({
      listTraces: Effect.fn("traces.list")(function* ({ query }) {
        const projectId = yield* requireProject("event:read")
        return yield* loadTracePage([projectId], [projectId], query)
      }),
      getTrace: Effect.fn("traces.get")(function* ({ params }) {
        const projectId = yield* requireProject("event:read")
        yield* Effect.annotateCurrentSpan({ traceId: params.traceId })
        return yield* loadTraceDetail([projectId], params.traceId)
      }),
      listOrganizationTraces: Effect.fn("traces.listOrganization")(function* ({ params, query }) {
        yield* Effect.annotateCurrentSpan({ organizationId: params.organizationId })
        const readable = yield* readableOrganizationEventProjectIds(params.organizationId)
        const wanted = query.projectIds
        const filterProjectIds =
          wanted === undefined ? readable : readable.filter((id) => wanted.includes(id))
        return yield* loadTracePage(filterProjectIds, readable, query)
      }),
      getOrganizationTrace: Effect.fn("traces.getOrganization")(function* ({ params }) {
        yield* Effect.annotateCurrentSpan({
          organizationId: params.organizationId,
          traceId: params.traceId,
        })
        const readable = yield* readableOrganizationEventProjectIds(params.organizationId)
        return yield* loadTraceDetail(readable, params.traceId)
      }),
      listTransactions: Effect.fn("traces.listTransactions")(function* ({ query }) {
        const projectId = yield* requireProject("event:read")
        const { filters } = yield* traceWindow(query)
        const page = yield* traces.listTransactions(projectId, {
          ...filters,
          query: Option.fromUndefinedOr(query.query),
          sort: query.sort ?? "count",
          direction: query.direction ?? "desc",
          limit: query.limit ?? pageSize,
          offset: query.offset ?? 0,
        })
        return { transactions: page.items, nextOffset: page.nextOffset }
      }),
      getTransactionStats: Effect.fn("traces.transactionStats")(function* ({ query }) {
        const projectId = yield* requireProject("event:read")
        const { now, filters } = yield* traceWindow(query)
        return yield* traces.getTransactionStats(projectId, {
          ...filters,
          transaction: Option.fromUndefinedOr(query.transaction),
          intervalSeconds: Option.fromUndefinedOr(query.intervalSeconds),
          now,
        })
      }),
      listTransactionEvents: Effect.fn("traces.listTransactionEvents")(function* ({ query }) {
        const projectId = yield* requireProject("event:read")
        const { filters } = yield* traceWindow(query)
        const page = yield* traces.listTransactionEvents(projectId, {
          ...filters,
          transaction: Option.fromUndefinedOr(query.transaction),
          status: Option.fromUndefinedOr(query.status),
          sort: query.sort ?? "timestamp",
          direction: query.direction ?? "desc",
          limit: query.limit ?? pageSize,
          offset: query.offset ?? 0,
        })
        return { events: page.items, nextOffset: page.nextOffset }
      }),
    })
  }),
)
