import { queryOptions } from "@tanstack/react-query"
import {
  DEFAULT_BREAKDOWN_SLICES,
  type EventFilterQuery,
  type ListOrganizationTracesArgs,
  type GetTransactionStatsArgs,
  type ListTransactionEventsArgs,
  type ListTransactionsArgs,
  type OrganizationId,
  type ProjectId,
  type TraceId,
} from "@watchpost/contract"

import { runApi } from "#/shared/api/client.ts"
import { compact } from "#/shared/object.ts"
import { organizationScope, projectScope } from "#/shared/query/queries.ts"
import type { SearchPatch } from "#/shared/router/search.ts"

import type { TracesSearch } from "./search.ts"

export type TraceWindowQuery = SearchPatch<EventFilterQuery>

export type TransactionListFilters = SearchPatch<
  Omit<ListTransactionsArgs["query"], "limit" | "sort" | "direction" | "offset">
> &
  Required<Pick<ListTransactionsArgs["query"], "sort" | "direction" | "offset">>

export type TransactionStatsFilters = SearchPatch<
  Omit<GetTransactionStatsArgs["query"], "intervalSeconds">
>

export type TransactionEventFilters = SearchPatch<
  Omit<
    ListTransactionEventsArgs["query"],
    "limit" | "transaction" | "sort" | "direction" | "offset" | "op"
  >
> &
  Required<
    Pick<ListTransactionEventsArgs["query"], "transaction" | "sort" | "direction" | "offset">
  >

export type TraceListFilters = SearchPatch<
  Omit<
    ListOrganizationTracesArgs["query"],
    "limit" | "breakdownSlices" | "projectIds" | "direction" | "offset"
  > &
    Pick<TracesSearch, "projectId">
> &
  Required<Pick<ListOrganizationTracesArgs["query"], "direction" | "offset">>

export const TRACE_PAGE_LIMIT = 50

const listTransactionsQuery = (filters: TransactionListFilters): ListTransactionsArgs["query"] => {
  const { sort, direction, offset, query, op, ...window } = filters
  return compact({
    ...window,
    query,
    op,
    sort,
    direction,
    limit: TRACE_PAGE_LIMIT,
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
    limit: TRACE_PAGE_LIMIT,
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
    limit: TRACE_PAGE_LIMIT,
    offset,
  })
}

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
