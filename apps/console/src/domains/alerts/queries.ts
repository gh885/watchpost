import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ProjectIdSchema, type AlertRuleView, type CreateAlertRuleArgs } from "@watchpost/contract"
import { Schema } from "effect"

import { request } from "#/shared/api/client.ts"

const decodeProjectId = Schema.decodeUnknownSync(ProjectIdSchema)

const alertRuleKeys = {
  rules: (projectId: string) => ["alert-rules", projectId] as const,
  hits: (projectId: string) => ["alert-hits", projectId] as const,
}

const alertDeliveryKeys = {
  all: (projectId: string) => ["alert-deliveries", projectId] as const,
  list: (projectId: string, state: string) => ["alert-deliveries", projectId, state] as const,
}

export type DeliveryState = "pending" | "processing" | "delivered" | "failed"

const alertDeliveriesQueryOptions = (projectId: string, state: DeliveryState | undefined) =>
  queryOptions({
    queryKey: alertDeliveryKeys.list(projectId, state ?? "all"),
    queryFn: ({ signal }) =>
      request(
        (api) =>
          api.alerts.listAlertDeliveries({
            params: { projectId: decodeProjectId(projectId) },
            query: { limit: 20, ...(state === undefined ? {} : { state }) },
          }),
        signal,
      ),
  })

const alertRulesQueryOptions = (projectId: string) =>
  queryOptions({
    queryKey: alertRuleKeys.rules(projectId),
    queryFn: ({ signal }) =>
      request(
        (api) => api.alerts.listAlertRules({ params: { projectId: decodeProjectId(projectId) } }),
        signal,
      ),
  })

const alertHitsQueryOptions = (projectId: string) =>
  queryOptions({
    queryKey: alertRuleKeys.hits(projectId),
    queryFn: ({ signal }) =>
      request(
        (api) =>
          api.alerts.listAlertHits({
            params: { projectId: decodeProjectId(projectId) },
            query: { limit: 20 },
          }),
        signal,
      ),
  })

export function useAlertRules(projectId: string | undefined) {
  return useQuery({
    ...alertRulesQueryOptions(projectId ?? ""),
    enabled: projectId !== undefined,
  })
}

export function useAlertHits(projectId: string | undefined) {
  return useQuery({
    ...alertHitsQueryOptions(projectId ?? ""),
    enabled: projectId !== undefined,
  })
}

const useInvalidateRules = (projectId: string | undefined) => {
  const queryClient = useQueryClient()
  return async () => {
    if (projectId === undefined) return
    await queryClient.invalidateQueries({ queryKey: alertRuleKeys.rules(projectId) })
  }
}

export function useCreateAlertRule(projectId: string | undefined) {
  const invalidate = useInvalidateRules(projectId)
  return useMutation({
    mutationFn: (payload: CreateAlertRuleArgs["payload"]) =>
      request((api) =>
        api.alerts.createAlertRule({
          params: { projectId: decodeProjectId(projectId ?? "") },
          payload,
        }),
      ),
    onSuccess: invalidate,
  })
}

export function useUpdateAlertRule(projectId: string | undefined) {
  const invalidate = useInvalidateRules(projectId)
  return useMutation({
    mutationFn: (input: {
      readonly ruleId: AlertRuleView["id"]
      readonly payload: CreateAlertRuleArgs["payload"]
    }) =>
      request((api) =>
        api.alerts.updateAlertRule({
          params: { projectId: decodeProjectId(projectId ?? ""), ruleId: input.ruleId },
          payload: input.payload,
        }),
      ),
    onSuccess: invalidate,
  })
}

export function useDeleteAlertRule(projectId: string | undefined) {
  const invalidate = useInvalidateRules(projectId)
  return useMutation({
    mutationFn: (ruleId: AlertRuleView["id"]) =>
      request((api) =>
        api.alerts.deleteAlertRule({
          params: { projectId: decodeProjectId(projectId ?? ""), ruleId },
        }),
      ),
    onSuccess: invalidate,
  })
}

export function useAlertDeliveries(
  projectId: string | undefined,
  state: DeliveryState | undefined,
) {
  return useQuery({
    ...alertDeliveriesQueryOptions(projectId ?? "", state),
    enabled: projectId !== undefined,
  })
}

export function useRetryAlertDelivery(projectId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (deliveryId: string) =>
      request((api) =>
        api.alerts.retryAlertDelivery({
          params: { projectId: decodeProjectId(projectId ?? ""), deliveryId },
        }),
      ),
    onSuccess: async () => {
      if (projectId === undefined) return
      await queryClient.invalidateQueries({ queryKey: alertDeliveryKeys.all(projectId) })
    },
  })
}
