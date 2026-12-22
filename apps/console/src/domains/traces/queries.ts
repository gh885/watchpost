import { queryOptions } from "@tanstack/react-query"
import type {
  ListOrganizationTracesArgs,
  ListTransactionEventsArgs,
  ListTransactionsArgs,
  SortDirection,
  TransactionEventSort,
  TransactionSort,
} from "@watchpost/contract"

import { runApi } from "#/shared/api/client.ts"
import { decodeOrganizationId, decodeProjectId, decodeTraceId } from "#/shared/api/ids.ts"
import { compact } from "#/shared/lib/object.ts"
import { organizationScope, projectScope } from "#/shared/query/queries.ts"

export type TraceWindowQuery = {
  readonly environment?: string | undefined
  readonly release?: string | undefined
  readonly start?: number | undefined
  readonly end?: number | undefined
}

export type TransactionListFilters = TraceWindowQuery & {
  readonly query?: string | undefined
  readonly op?: string | undefined
  readonly sort: TransactionSort
  readonly direction: SortDirection
  readonly offset: number
}

export type TransactionStatsFilters = TraceWindowQuery & {
  readonly transaction?: string | undefined
  readonly op?: string | undefined
}

export type TransactionEventFilters = TraceWindowQuery & {
  readonly transaction: string
  readonly status?: string | undefined
  readonly sort: TransactionEventSort
  readonly direction: SortDirection
  readonly offset: number
}

export type TraceListFilters = TraceWindowQuery & {
  readonly projectId?: string | undefined
  readonly query?: string | undefined
  readonly op?: string | undefined
  readonly direction: SortDirection
  readonly offset: number
}

const DEFAULT_BREAKDOWN_SLICES = 40
const PAGE_LIMIT = 50

const listTransactionsQuery = (filters: TransactionListFilters): ListTransactionsArgs["query"] => {
  const { sort, direction, offset, query, op, ...window } = filters
  return compact({
    ...window,
    query,
    op,
    sort,
    direction,
    limit: PAGE_LIMIT,
    offset,
  })
}

const listOrganizationTracesQuery = (
  filters: TraceListFilters,
): ListOrganizationTracesArgs["query"] => {
  const { projectId, direction, offset, query, op, ...window } = filters
  return compact({
    ...window,
    projectIds: projectId === undefined ? undefined : [decodeProjectId(projectId)],
    query,
    op,
    direction,
    limit: PAGE_LIMIT,
    offset,
    breakdownSlices: DEFAULT_BREAKDOWN_SLICES,
  })
}

const listTransactionEventsQuery = (
  filters: TransactionEventFilters,
): ListTransactionEventsArgs["query"] => {
  const { sort, direction, offset, transaction, status, ...window } = filters
  return compact({
    ...window,
    transaction,
    status,
    sort,
    direction,
    limit: PAGE_LIMIT,
    offset,
  })
}

export const TRACE_BREAKDOWN_SLICES = DEFAULT_BREAKDOWN_SLICES

export const traceQueries = {
  all: (projectId?: string) => [...projectScope(projectId), "traces"] as const,
  organizationAll: (organizationId?: string) =>
    [...organizationScope(organizationId), "traces"] as const,
  organizationDetail: (organizationId: string, traceId: string) =>
    queryOptions({
      queryKey: [...traceQueries.organizationAll(organizationId), "detail", traceId] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.traces.getOrganizationTrace({
              params: {
                organizationId: decodeOrganizationId(organizationId),
                traceId: decodeTraceId(traceId),
              },
            }),
          signal,
        ),
    }),
  organizationList: (organizationId: string, filters: TraceListFilters) =>
    queryOptions({
      queryKey: [...traceQueries.organizationAll(organizationId), "list", filters] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.traces.listOrganizationTraces({
              params: { organizationId: decodeOrganizationId(organizationId) },
              query: listOrganizationTracesQuery(filters),
            }),
          signal,
        ),
    }),
  transactions: (projectId: string, filters: TransactionListFilters) =>
    queryOptions({
      queryKey: [...traceQueries.all(projectId), "transactions", filters] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.traces.listTransactions({
              params: { projectId: decodeProjectId(projectId) },
              query: listTransactionsQuery(filters),
            }),
          signal,
        ),
    }),
  transactionStats: (projectId: string, filters: TransactionStatsFilters) =>
    queryOptions({
      queryKey: [...traceQueries.all(projectId), "transaction-stats", filters] as const,
      queryFn: ({ signal }) => {
        const { transaction, op, ...window } = filters
        return runApi(
          (api) =>
            api.traces.getTransactionStats({
              params: { projectId: decodeProjectId(projectId) },
              query: compact({ ...window, transaction, op }),
            }),
          signal,
        )
      },
    }),
  transactionEvents: (projectId: string, filters: TransactionEventFilters) =>
    queryOptions({
      queryKey: [...traceQueries.all(projectId), "transaction-events", filters] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.traces.listTransactionEvents({
              params: { projectId: decodeProjectId(projectId) },
              query: listTransactionEventsQuery(filters),
            }),
          signal,
        ),
    }),
}
