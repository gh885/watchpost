import type { AlertRule } from "@watchpost/alerts"
import {
  AlertStore,
  NotificationOutbox,
  parseAlertActions,
  type RuleStats,
} from "@watchpost/alerts/service"
import { api, type AlertRuleView } from "@watchpost/contract"
import { NotFoundError } from "@watchpost/failure"
import { Database } from "@watchpost/postgres"
import { Context, Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { currentAuditContext, recordAudit } from "../audit/record.ts"
import { requireFound, requireProject } from "../auth/scopes.ts"

const RECENT_LIMIT = 20

export class WebhookPolicy extends Context.Service<
  WebhookPolicy,
  { readonly allowPrivateTargets: boolean }
>()("watchpost/api/WebhookPolicy") {}

const toAlertRuleView = (rule: AlertRule, stats: RuleStats | undefined): AlertRuleView => ({
  id: rule.id,
  projectId: rule.project_id,
  name: rule.name,
  environment: rule.environment,
  condition: rule.condition,
  throttleSeconds: rule.throttle_seconds,
  enabled: rule.enabled,
  actions: rule.actions,
  createdAt: rule.created_at,
  hits: stats?.hits ?? 0,
  lastFiredAt: stats?.lastFiredAt ?? Option.none(),
})

export const alertsHandlers = HttpApiBuilder.group(api, "alerts", (handlers) =>
  Effect.gen(function* () {
    const store = yield* AlertStore
    const outbox = yield* NotificationOutbox
    const webhookPolicy = yield* WebhookPolicy
    const database = yield* Database

    return handlers.handleAll({
      listAlertRules: Effect.fn("alerts.listRules")(function* () {
        const projectId = yield* requireProject("alert:read")
        const rules = yield* store.allRules(projectId)
        const stats = yield* store.stats(projectId)
        return { rules: rules.map((rule) => toAlertRuleView(rule, stats.get(rule.id))) }
      }),
      createAlertRule: Effect.fn("alerts.createRule")(function* ({ payload }) {
        const projectId = yield* requireProject("alert:write")
        const actions = (yield* parseAlertActions(payload.actions, webhookPolicy)).map(
          (parsed) => parsed.source,
        )
        return yield* database.transaction(
          Effect.gen(function* () {
            const rule = yield* store.createRule({
              projectId,
              ...payload,
              actions,
              environment: payload.environment ?? Option.none(),
            })
            const context = yield* currentAuditContext
            yield* recordAudit({
              ...context,
              action: "alertRule.create",
              targetType: "alertRule",
              targetId: rule.id,
              targetLabel: rule.name,
            })
            return toAlertRuleView(rule, undefined)
          }),
        )
      }),
      updateAlertRule: Effect.fn("alerts.updateRule")(function* ({ params, payload }) {
        const projectId = yield* requireProject("alert:write")
        yield* Effect.annotateCurrentSpan({ ruleId: params.ruleId })
        const actions = (yield* parseAlertActions(payload.actions, webhookPolicy)).map(
          (parsed) => parsed.source,
        )
        const updated = yield* database.transaction(
          Effect.gen(function* () {
            const rule = yield* requireFound(
              store.updateRule(projectId, params.ruleId, {
                ...payload,
                actions,
                environment: payload.environment ?? Option.none(),
              }),
            )
            const context = yield* currentAuditContext
            yield* recordAudit({
              ...context,
              action: "alertRule.edit",
              targetType: "alertRule",
              targetId: rule.id,
              targetLabel: rule.name,
            })
            return rule
          }),
        )
        const stats = yield* store.stats(projectId)
        return toAlertRuleView(updated, stats.get(updated.id))
      }),
      deleteAlertRule: Effect.fn("alerts.deleteRule")(function* ({ params }) {
        const projectId = yield* requireProject("alert:write")
        yield* Effect.annotateCurrentSpan({ ruleId: params.ruleId })
        const deleted = yield* database.transaction(
          Effect.gen(function* () {
            const existing = (yield* store.allRules(projectId)).find(
              (rule) => rule.id === params.ruleId,
            )
            const removed = yield* store.deleteRule(projectId, params.ruleId)
            if (!removed) return false
            const context = yield* currentAuditContext
            yield* recordAudit({
              ...context,
              action: "alertRule.delete",
              targetType: "alertRule",
              targetId: params.ruleId,
              targetLabel: existing === undefined ? params.ruleId : existing.name,
            })
            return true
          }),
        )
        if (!deleted) return yield* new NotFoundError()
        return { deleted }
      }),
      listAlertHits: Effect.fn("alerts.hits")(function* ({ query }) {
        const projectId = yield* requireProject("alert:read")
        return { hits: yield* store.recentHits(projectId, query.limit ?? RECENT_LIMIT) }
      }),
      listAlertDeliveries: Effect.fn("alerts.deliveries")(function* ({ query }) {
        const projectId = yield* requireProject("alert:read")
        const deliveries = yield* outbox.deliveries(projectId, {
          state: Option.fromUndefinedOr(query.state),
          limit: query.limit ?? RECENT_LIMIT,
        })
        return { deliveries }
      }),
      retryAlertDelivery: Effect.fn("alerts.retryDelivery")(function* ({ params }) {
        const projectId = yield* requireProject("alert:write")
        yield* Effect.annotateCurrentSpan({ deliveryId: params.deliveryId })
        return yield* requireFound(outbox.retry(projectId, params.deliveryId))
      }),
    })
  }),
)
