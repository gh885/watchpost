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

import { compact } from "#/shared/object.ts"
import { apiQuery, organizationScope, projectScope } from "#/shared/query/queries.ts"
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
    apiQuery([...traceQueries.organizationAll(organizationId), "detail", traceId] as const, (api) =>
      api.traces.getOrganizationTrace({ params: { organizationId, traceId } }),
    ),
  organizationList: (organizationId: OrganizationId, filters: TraceListFilters) =>
    apiQuery([...traceQueries.organizationAll(organizationId), "list", filters] as const, (api) =>
      api.traces.listOrganizationTraces({
        params: { organizationId },
        query: listOrganizationTracesQuery(filters),
      }),
    ),
  transactions: (projectId: ProjectId, filters: TransactionListFilters) =>
    apiQuery([...traceQueries.all(projectId), "transactions", filters] as const, (api) =>
      api.traces.listTransactions({
        params: { projectId },
        query: listTransactionsQuery(filters),
      }),
    ),
  transactionStats: (projectId: ProjectId, filters: TransactionStatsFilters) =>
    apiQuery([...traceQueries.all(projectId), "transaction-stats", filters] as const, (api) => {
      const { transaction, op, ...window } = filters
      return api.traces.getTransactionStats({
        params: { projectId },
        query: compact({ ...window, transaction, op }),
      })
    }),
  transactionEvents: (projectId: ProjectId, filters: TransactionEventFilters) =>
    apiQuery([...traceQueries.all(projectId), "transaction-events", filters] as const, (api) =>
      api.traces.listTransactionEvents({
        params: { projectId },
        query: listTransactionEventsQuery(filters),
      }),
    ),
}
