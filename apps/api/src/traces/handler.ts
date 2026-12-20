import { api } from "@watchpost/contract"
import { EventStore } from "@watchpost/eventstore/service"
import { NotFoundError } from "@watchpost/failure"
import { nowEpochSeconds } from "@watchpost/runtime/runtime"
import { DEFAULT_BREAKDOWN_SLICES } from "@watchpost/traces"
import { TraceStore } from "@watchpost/traces/service"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { requireProject } from "../auth/scopes.ts"
import { PageSize } from "../http/pagination.ts"

const DEFAULT_RANGE_SECONDS = 86_400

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

    return handlers.handleAll({
      listTraces: Effect.fn("traces.list")(function* ({ query }) {
        const projectId = yield* requireProject("event:read")
        const { filters } = yield* traceWindow(query)
        const page = yield* traces.listTraces(projectId, {
          ...filters,
          query: Option.fromUndefinedOr(query.query),
          direction: query.direction ?? "desc",
          breakdownSlices: query.breakdownSlices ?? DEFAULT_BREAKDOWN_SLICES,
          limit: query.limit ?? pageSize,
          offset: query.offset ?? 0,
        })
        const errorCounts = yield* events.countByTraces(
          projectId,
          page.items.map((item) => item.trace_id),
        )
        return {
          traces: page.items.map((item) => ({
            ...item,
            error_count: errorCounts[item.trace_id] ?? 0,
          })),
          nextOffset: page.nextOffset,
        }
      }),
      getTrace: Effect.fn("traces.get")(function* ({ params }) {
        const projectId = yield* requireProject("event:read")
        yield* Effect.annotateCurrentSpan({ traceId: params.traceId })
        const spans = yield* traces.getTrace(projectId, params.traceId)
        const errors = yield* events.listByTrace(projectId, params.traceId)
        if (Option.isNone(spans) && errors.length === 0) {
          return yield* new NotFoundError({ detail: "Trace 不存在" })
        }
        return {
          trace_id: params.traceId,
          spans: Option.getOrElse(spans, () => []),
          errors,
        }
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
