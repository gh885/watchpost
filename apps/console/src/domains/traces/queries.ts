import { queryOptions } from "@tanstack/react-query"
import type {
  ListOrganizationTracesArgs,
  ListTransactionEventsArgs,
  ListTransactionsArgs,
  OrganizationId,
  ProjectId,
  SortDirection,
  TraceId,
  TransactionEventSort,
  TransactionSort,
} from "@watchpost/contract"

import { runApi } from "#/shared/api/client.ts"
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
  readonly projectId?: ProjectId | undefined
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
    projectIds: projectId === undefined ? undefined : [projectId],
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
  all: (projectId?: ProjectId) => [...projectScope(projectId), "traces"] as const,
  organizationAll: (organizationId?: OrganizationId) =>
    [...organizationScope(organizationId), "traces"] as const,
  organizationDetail: (organizationId: OrganizationId, traceId: TraceId) =>
    queryOptions({
      queryKey: [...traceQueries.organizationAll(organizationId), "detail", traceId] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.traces.getOrganizationTrace({
              params: {
                organizationId,
                traceId,
              },
            }),
          signal,
        ),
    }),
  organizationList: (organizationId: OrganizationId, filters: TraceListFilters) =>
    queryOptions({
      queryKey: [...traceQueries.organizationAll(organizationId), "list", filters] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.traces.listOrganizationTraces({
              params: { organizationId },
              query: listOrganizationTracesQuery(filters),
            }),
          signal,
        ),
    }),
  transactions: (projectId: ProjectId, filters: TransactionListFilters) =>
    queryOptions({
      queryKey: [...traceQueries.all(projectId), "transactions", filters] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.traces.listTransactions({
              params: { projectId },
              query: listTransactionsQuery(filters),
            }),
          signal,
        ),
    }),
  transactionStats: (projectId: ProjectId, filters: TransactionStatsFilters) =>
    queryOptions({
      queryKey: [...traceQueries.all(projectId), "transaction-stats", filters] as const,
      queryFn: ({ signal }) => {
        const { transaction, op, ...window } = filters
        return runApi(
          (api) =>
            api.traces.getTransactionStats({
              params: { projectId },
              query: compact({ ...window, transaction, op }),
            }),
          signal,
        )
      },
    }),
  transactionEvents: (projectId: ProjectId, filters: TransactionEventFilters) =>
    queryOptions({
      queryKey: [...traceQueries.all(projectId), "transaction-events", filters] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.traces.listTransactionEvents({
              params: { projectId },
              query: listTransactionEventsQuery(filters),
            }),
          signal,
        ),
    }),
}
