import type { AlertRule } from "@watchpost/alerts"
import {
  AlertStore,
  NotificationOutbox,
  type RuleStats,
  parseAlertActionSources,
} from "@watchpost/alerts/db"
import { api, type AlertRuleView } from "@watchpost/contract"
import { Context, Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { auditProjectChildMutation } from "../audit/mutation.ts"
import { requireFound } from "../auth/scopes.ts"

const RECENT_LIMIT = 20

export class WebhookPolicy extends Context.Service<
  WebhookPolicy,
  { readonly allowPrivateTargets: boolean }
>()("watchpost/api/WebhookPolicy") {}

const toAlertRuleView = (rule: AlertRule, stats: RuleStats | undefined): AlertRuleView => ({
  ...rule,
  hits: stats?.hits ?? 0,
  lastFiredAt: stats?.lastFiredAt ?? Option.none(),
})

export const alertsHandlers = HttpApiBuilder.group(api, "alerts", (handlers) =>
  Effect.gen(function* () {
    const store = yield* AlertStore
    const outbox = yield* NotificationOutbox
    const webhookPolicy = yield* WebhookPolicy

    return handlers.handleAll({
      listAlertRules: Effect.fn("alerts.listRules")(function* ({ params: { projectId } }) {
        const [rules, stats] = yield* Effect.all(
          [store.allRules(projectId), store.stats(projectId)],
          { concurrency: 2 },
        )
        return { rules: rules.map((rule) => toAlertRuleView(rule, stats.get(rule.id))) }
      }),
      createAlertRule: Effect.fn("alerts.createRule")(function* ({
        params: { projectId },
        payload,
      }) {
        const actions = yield* parseAlertActionSources(payload.actions, webhookPolicy)
        const rule = yield* auditProjectChildMutation(
          projectId,
          store.createRule({
            projectId,
            ...payload,
            actions,
            environment: payload.environment ?? Option.none(),
          }),
          (created) => ({
            action: "alertRule.create",
            targetType: "alertRule",
            targetId: created.id,
            targetLabel: created.name,
          }),
        )
        return toAlertRuleView(rule, undefined)
      }),
      updateAlertRule: Effect.fn("alerts.updateRule")(function* ({
        params: { projectId, ruleId },
        payload,
      }) {
        const actions = yield* parseAlertActionSources(payload.actions, webhookPolicy)
        const updated = yield* auditProjectChildMutation(
          projectId,
          requireFound(
            store.updateRule(projectId, ruleId, {
              ...payload,
              actions,
              environment: payload.environment ?? Option.none(),
            }),
          ),
          (rule) => ({
            action: "alertRule.edit",
            targetType: "alertRule",
            targetId: rule.id,
            targetLabel: rule.name,
          }),
        )
        const stats = yield* store.stats(projectId)
        return toAlertRuleView(updated, stats.get(updated.id))
      }),
      deleteAlertRule: Effect.fn("alerts.deleteRule")(function* ({
        params: { projectId, ruleId },
      }) {
        yield* auditProjectChildMutation(
          projectId,
          requireFound(store.deleteRule(projectId, ruleId)),
          (removed) => ({
            action: "alertRule.delete",
            targetType: "alertRule",
            targetId: removed.id,
            targetLabel: removed.name,
          }),
        )
        return { deleted: true }
      }),
      listAlertHits: Effect.fn("alerts.hits")(function* ({ params: { projectId }, query }) {
        return { hits: yield* store.recentHits(projectId, query.limit ?? RECENT_LIMIT) }
      }),
      listAlertDeliveries: Effect.fn("alerts.deliveries")(function* ({
        params: { projectId },
        query,
      }) {
        const deliveries = yield* outbox.deliveries(projectId, {
          state: Option.fromUndefinedOr(query.state),
          limit: query.limit ?? RECENT_LIMIT,
        })
        return { deliveries }
      }),
      retryAlertDelivery: Effect.fn("alerts.retryDelivery")(function* ({
        params: { projectId, deliveryId },
      }) {
        return yield* requireFound(outbox.retry(projectId, deliveryId))
      }),
    })
  }),
)
