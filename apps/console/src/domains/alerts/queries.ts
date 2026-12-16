import { useQuery } from "@tanstack/react-query"
import type { AlertRuleView, CreateAlertRuleArgs } from "@watchpost/contract"

import { callApi } from "#/shared/api/client.ts"
import { decodeProjectId } from "#/shared/api/ids.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"

export type DeliveryState = "pending" | "processing" | "delivered" | "failed"

const paramsOf = (projectId: string | undefined) => ({
  projectId: decodeProjectId(projectId ?? ""),
})

const useAlertQuery = <T>(
  queryKey: readonly unknown[],
  projectId: string | undefined,
  fn: (signal: AbortSignal) => Promise<T>,
) => useQuery({ queryKey, enabled: projectId !== undefined, queryFn: ({ signal }) => fn(signal) })

const useAlertMutation = <TData, TVars>(
  scope: "alert-rules" | "alert-deliveries",
  projectId: string | undefined,
  fn: (vars: TVars) => Promise<TData>,
) => useInvalidatingMutation(fn, () => (projectId === undefined ? [] : [[scope, projectId]]))

export const useAlertRules = (projectId: string | undefined) =>
  useAlertQuery(["alert-rules", projectId ?? ""], projectId, (signal) =>
    callApi((api) => api.alerts.listAlertRules({ params: paramsOf(projectId) }), signal),
  )

export const useAlertHits = (projectId: string | undefined) =>
  useAlertQuery(["alert-hits", projectId ?? ""], projectId, (signal) =>
    callApi(
      (api) => api.alerts.listAlertHits({ params: paramsOf(projectId), query: { limit: 20 } }),
      signal,
    ),
  )

export const useCreateAlertRule = (projectId: string | undefined) =>
  useAlertMutation("alert-rules", projectId, (payload: CreateAlertRuleArgs["payload"]) =>
    callApi((api) => api.alerts.createAlertRule({ params: paramsOf(projectId), payload })),
  )

export const useUpdateAlertRule = (projectId: string | undefined) =>
  useAlertMutation(
    "alert-rules",
    projectId,
    (input: {
      readonly ruleId: AlertRuleView["id"]
      readonly payload: CreateAlertRuleArgs["payload"]
    }) =>
      callApi((api) =>
        api.alerts.updateAlertRule({
          params: { ...paramsOf(projectId), ruleId: input.ruleId },
          payload: input.payload,
        }),
      ),
  )

export const useDeleteAlertRule = (projectId: string | undefined) =>
  useAlertMutation("alert-rules", projectId, (ruleId: AlertRuleView["id"]) =>
    callApi((api) => api.alerts.deleteAlertRule({ params: { ...paramsOf(projectId), ruleId } })),
  )

export const useAlertDeliveries = (
  projectId: string | undefined,
  state: DeliveryState | undefined,
) =>
  useAlertQuery(["alert-deliveries", projectId ?? "", state ?? "all"], projectId, (signal) =>
    callApi(
      (api) =>
        api.alerts.listAlertDeliveries({
          params: paramsOf(projectId),
          query: { limit: 20, ...(state === undefined ? {} : { state }) },
        }),
      signal,
    ),
  )

export const useRetryAlertDelivery = (projectId: string | undefined) =>
  useAlertMutation("alert-deliveries", projectId, (deliveryId: string) =>
    callApi((api) =>
      api.alerts.retryAlertDelivery({ params: { ...paramsOf(projectId), deliveryId } }),
    ),
  )
