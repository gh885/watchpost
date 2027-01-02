import type {
  AlertRuleView,
  CreateAlertRuleArgs,
  DeliveryState,
  ProjectId,
} from "@watchpost/contract"

import { runApi } from "#/shared/api/client.ts"
import { compact } from "#/shared/object.ts"
import { useInvalidatingMutation } from "#/shared/query/mutations.ts"
import { apiQuery, projectScope } from "#/shared/query/queries.ts"

export const RECENT_ALERT_LIMIT = 20

export const alertQueries = {
  all: (projectId: ProjectId) => [...projectScope(projectId), "alerts"] as const,
  rules: (projectId: ProjectId) =>
    apiQuery([...alertQueries.all(projectId), "rules"] as const, (api) =>
      api.alerts.listAlertRules({ params: { projectId } }),
    ),
  hits: (projectId: ProjectId) =>
    apiQuery([...alertQueries.all(projectId), "hits"] as const, (api) =>
      api.alerts.listAlertHits({ params: { projectId }, query: { limit: RECENT_ALERT_LIMIT } }),
    ),
  deliveriesPrefix: (projectId: ProjectId) =>
    [...alertQueries.all(projectId), "deliveries"] as const,
  deliveries: (projectId: ProjectId, state?: DeliveryState) =>
    apiQuery([...alertQueries.deliveriesPrefix(projectId), { state }] as const, (api) =>
      api.alerts.listAlertDeliveries({
        params: { projectId },
        query: compact({ limit: RECENT_ALERT_LIMIT, state }),
      }),
    ),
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
