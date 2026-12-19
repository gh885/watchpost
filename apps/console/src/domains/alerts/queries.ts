import { queryOptions, skipToken, useQuery } from "@tanstack/react-query"
import type { AlertRuleView, CreateAlertRuleArgs } from "@watchpost/contract"
import { Effect } from "effect"

import { ApiClient, apiRuntime } from "#/shared/api/client.ts"
import { decodeProjectId } from "#/shared/api/ids.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { hasId, projectScope } from "#/shared/query/scopes.ts"

export type DeliveryState = "pending" | "processing" | "delivered" | "failed"

const alertQueries = {
  all: (projectId?: string) => [...projectScope(projectId), "alerts"] as const,
  rules: (projectId?: string) =>
    queryOptions({
      queryKey: [...alertQueries.all(projectId), "rules"] as const,
      queryFn: hasId(projectId)
        ? ({ signal }) =>
            apiRuntime.runPromise(
              Effect.flatMap(ApiClient, (api) =>
                api.alerts.listAlertRules({ params: { projectId: decodeProjectId(projectId) } }),
              ),
              { signal },
            )
        : skipToken,
    }),
  hits: (projectId?: string) =>
    queryOptions({
      queryKey: [...alertQueries.all(projectId), "hits"] as const,
      queryFn: hasId(projectId)
        ? ({ signal }) =>
            apiRuntime.runPromise(
              Effect.flatMap(ApiClient, (api) =>
                api.alerts.listAlertHits({
                  params: { projectId: decodeProjectId(projectId) },
                  query: { limit: 20 },
                }),
              ),
              { signal },
            )
        : skipToken,
    }),
  deliveriesPrefix: (projectId?: string) => [...alertQueries.all(projectId), "deliveries"] as const,
  deliveries: (projectId?: string, state?: DeliveryState) =>
    queryOptions({
      queryKey: [...alertQueries.deliveriesPrefix(projectId), { state }] as const,
      queryFn: hasId(projectId)
        ? ({ signal }) =>
            apiRuntime.runPromise(
              Effect.flatMap(ApiClient, (api) =>
                api.alerts.listAlertDeliveries({
                  params: { projectId: decodeProjectId(projectId) },
                  query: { limit: 20, ...(state === undefined ? {} : { state }) },
                }),
              ),
              { signal },
            )
        : skipToken,
    }),
}

export const useAlertRules = (projectId?: string) => useQuery(alertQueries.rules(projectId))

export const useAlertHits = (projectId?: string) => useQuery(alertQueries.hits(projectId))

export const useAlertDeliveries = (projectId?: string, state?: DeliveryState) =>
  useQuery(alertQueries.deliveries(projectId, state))

export const useCreateAlertRule = (projectId: string) =>
  useInvalidatingMutation(
    (payload: CreateAlertRuleArgs["payload"]) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.alerts.createAlertRule({
            params: { projectId: decodeProjectId(projectId) },
            payload,
          }),
        ),
      ),
    () => [alertQueries.rules(projectId).queryKey],
  )

export const useUpdateAlertRule = (projectId: string) =>
  useInvalidatingMutation(
    (input: {
      readonly ruleId: AlertRuleView["id"]
      readonly payload: CreateAlertRuleArgs["payload"]
    }) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.alerts.updateAlertRule({
            params: { projectId: decodeProjectId(projectId), ruleId: input.ruleId },
            payload: input.payload,
          }),
        ),
      ),
    () => [alertQueries.rules(projectId).queryKey],
  )

export const useDeleteAlertRule = (projectId: string) =>
  useInvalidatingMutation(
    (ruleId: AlertRuleView["id"]) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.alerts.deleteAlertRule({
            params: { projectId: decodeProjectId(projectId), ruleId },
          }),
        ),
      ),
    () => [alertQueries.rules(projectId).queryKey],
  )

export const useRetryAlertDelivery = (projectId: string) =>
  useInvalidatingMutation(
    (deliveryId: string) =>
      apiRuntime.runPromise(
        Effect.flatMap(ApiClient, (api) =>
          api.alerts.retryAlertDelivery({
            params: { projectId: decodeProjectId(projectId), deliveryId },
          }),
        ),
      ),
    () => [alertQueries.deliveriesPrefix(projectId)],
  )
