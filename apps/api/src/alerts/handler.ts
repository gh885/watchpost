import type { AlertRule } from "@watchpost/alerts"
import { AlertStore, NotificationOutbox } from "@watchpost/alerts/service"
import {
  CurrentProject,
  type CreateAlertRuleArgs,
  type DeleteAlertRuleArgs,
  type ListAlertHitsArgs,
  type ListAlertDeliveriesArgs,
  type ListAlertRulesArgs,
  type RetryAlertDeliveryArgs,
  type UpdateAlertRuleArgs,
  type AlertRuleView,
} from "@watchpost/contract"
import { NotFoundError } from "@watchpost/failure"
import { Effect, Option } from "effect"

import { requireScope } from "../auth/scopes.ts"

const RECENT_HITS_LIMIT = 20

const RECENT_DELIVERIES_LIMIT = 20

const toAlertRuleView = (
  rule: AlertRule,
  stats: { readonly hits: number; readonly lastFiredAt: Option.Option<number> } | undefined,
): AlertRuleView => ({
  id: rule.id,
  projectId: rule.project_id,
  name: rule.name,
  condition: rule.condition,
  throttleSeconds: rule.throttle_seconds,
  enabled: rule.enabled,
  actions: rule.actions,
  createdAt: rule.created_at,
  hits: stats?.hits ?? 0,
  lastFiredAt: stats?.lastFiredAt ?? Option.none(),
})

export const listAlertRules = Effect.fn("alerts.listRules")(function* (_args: ListAlertRulesArgs) {
  yield* requireScope("alert:read")
  const store = yield* AlertStore
  const projectId = yield* CurrentProject
  const rules = yield* store.allRules(projectId)
  const stats = yield* store.stats(projectId)
  return {
    rules: rules.map((rule) => toAlertRuleView(rule, stats.get(rule.id))),
  }
})

export const createAlertRule = Effect.fn("alerts.createRule")(function* ({
  payload,
}: CreateAlertRuleArgs) {
  yield* requireScope("alert:write")
  const store = yield* AlertStore
  const projectId = yield* CurrentProject
  const rule = yield* store.createRule({
    projectId,
    name: payload.name,
    condition: payload.condition,
    throttleSeconds: payload.throttleSeconds,
    enabled: payload.enabled,
    actions: payload.actions,
  })
  return toAlertRuleView(rule, undefined)
})

export const updateAlertRule = Effect.fn("alerts.updateRule")(function* ({
  params,
  payload,
}: UpdateAlertRuleArgs) {
  yield* requireScope("alert:write")
  const store = yield* AlertStore
  const projectId = yield* CurrentProject
  yield* Effect.annotateCurrentSpan({ ruleId: params.ruleId })
  const updated = yield* store.updateRule(projectId, params.ruleId, {
    name: payload.name,
    condition: payload.condition,
    throttleSeconds: payload.throttleSeconds,
    enabled: payload.enabled,
    actions: payload.actions,
  })
  if (Option.isNone(updated)) return yield* new NotFoundError()
  const stats = yield* store.stats(projectId)
  return toAlertRuleView(updated.value, stats.get(updated.value.id))
})

export const deleteAlertRule = Effect.fn("alerts.deleteRule")(function* ({
  params,
}: DeleteAlertRuleArgs) {
  yield* requireScope("alert:write")
  const store = yield* AlertStore
  const projectId = yield* CurrentProject
  yield* Effect.annotateCurrentSpan({ ruleId: params.ruleId })
  const deleted = yield* store.deleteRule(projectId, params.ruleId)
  if (!deleted) return yield* new NotFoundError()
  return { deleted }
})

export const listAlertHits = Effect.fn("alerts.hits")(function* ({ query }: ListAlertHitsArgs) {
  yield* requireScope("alert:read")
  const store = yield* AlertStore
  const projectId = yield* CurrentProject
  const hits = yield* store.recentHits(projectId, query.limit ?? RECENT_HITS_LIMIT)
  return { hits }
})

export const listAlertDeliveries = Effect.fn("alerts.deliveries")(function* ({
  query,
}: ListAlertDeliveriesArgs) {
  yield* requireScope("alert:read")
  const outbox = yield* NotificationOutbox
  const projectId = yield* CurrentProject
  const deliveries = yield* outbox.deliveries(projectId, {
    state: Option.fromUndefinedOr(query.state),
    limit: query.limit ?? RECENT_DELIVERIES_LIMIT,
  })
  return { deliveries }
})

export const retryAlertDelivery = Effect.fn("alerts.retryDelivery")(function* ({
  params,
}: RetryAlertDeliveryArgs) {
  yield* requireScope("alert:write")
  const outbox = yield* NotificationOutbox
  const projectId = yield* CurrentProject
  yield* Effect.annotateCurrentSpan({ deliveryId: params.deliveryId })
  const retried = yield* outbox.retry(projectId, params.deliveryId)
  if (Option.isNone(retried)) return yield* new NotFoundError()
  return retried.value
})
