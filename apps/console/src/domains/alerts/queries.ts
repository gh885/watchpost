import { queryOptions } from "@tanstack/react-query"
import type {
  AlertRuleView,
  CreateAlertRuleArgs,
  DeliveryState,
  ProjectId,
} from "@watchpost/contract"

import { runApi } from "#/shared/api/client.ts"
import { compact } from "#/shared/lib/object.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { projectScope } from "#/shared/query/queries.ts"

export const RECENT_ALERT_LIMIT = 20

export const alertQueries = {
  all: (projectId: ProjectId) => [...projectScope(projectId), "alerts"] as const,
  rules: (projectId: ProjectId) =>
    queryOptions({
      queryKey: [...alertQueries.all(projectId), "rules"] as const,
      queryFn: ({ signal }) =>
        runApi((api) => api.alerts.listAlertRules({ params: { projectId } }), signal),
    }),
  hits: (projectId: ProjectId) =>
    queryOptions({
      queryKey: [...alertQueries.all(projectId), "hits"] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.alerts.listAlertHits({
              params: { projectId },
              query: { limit: RECENT_ALERT_LIMIT },
            }),
          signal,
        ),
    }),
  deliveriesPrefix: (projectId: ProjectId) =>
    [...alertQueries.all(projectId), "deliveries"] as const,
  deliveries: (projectId: ProjectId, state?: DeliveryState) =>
    queryOptions({
      queryKey: [...alertQueries.deliveriesPrefix(projectId), { state }] as const,
      queryFn: ({ signal }) =>
        runApi(
          (api) =>
            api.alerts.listAlertDeliveries({
              params: { projectId },
              query: compact({ limit: RECENT_ALERT_LIMIT, state }),
            }),
          signal,
        ),
    }),
}

export const useCreateAlertRule = (projectId: ProjectId) =>
  useInvalidatingMutation(
    (payload: CreateAlertRuleArgs["payload"]) =>
      runApi((api) =>
        api.alerts.createAlertRule({
          params: { projectId },
          payload,
        }),
      ),
    () => [alertQueries.rules(projectId).queryKey],
  )

export const useUpdateAlertRule = (projectId: ProjectId) =>
  useInvalidatingMutation(
    (input: {
      readonly ruleId: AlertRuleView["id"]
      readonly payload: CreateAlertRuleArgs["payload"]
    }) =>
      runApi((api) =>
        api.alerts.updateAlertRule({
          params: { projectId, ruleId: input.ruleId },
          payload: input.payload,
        }),
      ),
    () => [alertQueries.rules(projectId).queryKey],
  )

export const useDeleteAlertRule = (projectId: ProjectId) =>
  useInvalidatingMutation(
    (ruleId: AlertRuleView["id"]) =>
      runApi((api) =>
        api.alerts.deleteAlertRule({
          params: { projectId, ruleId },
        }),
      ),
    () => [alertQueries.rules(projectId).queryKey],
  )

export const useRetryAlertDelivery = (projectId: ProjectId) =>
  useInvalidatingMutation(
    (deliveryId: string) =>
      runApi((api) =>
        api.alerts.retryAlertDelivery({
          params: { projectId, deliveryId },
        }),
      ),
    () => [alertQueries.deliveriesPrefix(projectId)],
  )
