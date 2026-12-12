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
import { AlertStore, NotificationOutbox, type AlertError, type AlertRule } from "@watchpost/alerts"
import { NotFoundError, UnavailableError } from "@watchpost/model"
import { Effect, Option } from "effect"
import { handed } from "../handlers.ts"
import { requireScope } from "../scopes.ts"

const RECENT_HITS_LIMIT = 20

const RECENT_DELIVERIES_LIMIT = 20

const storeFailure = <A, R>(effect: Effect.Effect<A, AlertError, R>) =>
  effect.pipe(
    Effect.catchTag("LeaseLostError", (failure) =>
      Effect.fail(
        new UnavailableError({
          reason: "LeaseLost",
          ...(failure.detail === undefined ? {} : { detail: failure.detail }),
        }),
      ),
    ),
  )

const toView = (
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

export const listAlertRules = handed(
  Effect.fn("api.listAlertRules")(function* (_args: ListAlertRulesArgs) {
    yield* requireScope("alert:read")
    const store = yield* AlertStore
    const projectId = yield* CurrentProject
    const rules = yield* storeFailure(store.allRules(projectId))
    const stats = yield* storeFailure(store.stats(projectId))
    return {
      rules: rules.map((rule) => toView(rule, stats.get(rule.id))),
    }
  }),
)

export const createAlertRule = handed(
  Effect.fn("api.createAlertRule")(function* ({ payload }: CreateAlertRuleArgs) {
    yield* requireScope("alert:write")
    const store = yield* AlertStore
    const projectId = yield* CurrentProject
    const rule = yield* storeFailure(
      store.createRule({
        projectId,
        name: payload.name,
        condition: payload.condition,
        throttleSeconds: payload.throttleSeconds,
        enabled: payload.enabled,
        actions: payload.actions,
      }),
    )
    return toView(rule, undefined)
  }),
)

export const updateAlertRule = handed(
  Effect.fn("api.updateAlertRule")(function* ({ params, payload }: UpdateAlertRuleArgs) {
    yield* requireScope("alert:write")
    const store = yield* AlertStore
    const projectId = yield* CurrentProject
    const updated = yield* storeFailure(
      store.updateRule(projectId, params.ruleId, {
        name: payload.name,
        condition: payload.condition,
        throttleSeconds: payload.throttleSeconds,
        enabled: payload.enabled,
        actions: payload.actions,
      }),
    )
    if (Option.isNone(updated)) return yield* new NotFoundError()
    const stats = yield* storeFailure(store.stats(projectId))
    return toView(updated.value, stats.get(updated.value.id))
  }),
)

export const deleteAlertRule = handed(
  Effect.fn("api.deleteAlertRule")(function* ({ params }: DeleteAlertRuleArgs) {
    yield* requireScope("alert:write")
    const store = yield* AlertStore
    const projectId = yield* CurrentProject
    const deleted = yield* storeFailure(store.deleteRule(projectId, params.ruleId))
    if (!deleted) return yield* new NotFoundError()
    return { deleted }
  }),
)

export const listAlertHits = handed(
  Effect.fn("api.listAlertHits")(function* ({ query }: ListAlertHitsArgs) {
    yield* requireScope("alert:read")
    const store = yield* AlertStore
    const projectId = yield* CurrentProject
    const hits = yield* storeFailure(store.recentHits(projectId, query.limit ?? RECENT_HITS_LIMIT))
    return { hits }
  }),
)

export const listAlertDeliveries = handed(
  Effect.fn("api.listAlertDeliveries")(function* ({ query }: ListAlertDeliveriesArgs) {
    yield* requireScope("alert:read")
    const outbox = yield* NotificationOutbox
    const projectId = yield* CurrentProject
    const deliveries = yield* storeFailure(
      outbox.deliveries(projectId, {
        state: Option.fromUndefinedOr(query.state),
        limit: query.limit ?? RECENT_DELIVERIES_LIMIT,
      }),
    )
    return { deliveries }
  }),
)

export const retryAlertDelivery = handed(
  Effect.fn("api.retryAlertDelivery")(function* ({ params }: RetryAlertDeliveryArgs) {
    yield* requireScope("alert:write")
    const outbox = yield* NotificationOutbox
    const projectId = yield* CurrentProject
    const retried = yield* storeFailure(outbox.retry(projectId, params.deliveryId))
    if (Option.isNone(retried)) return yield* new NotFoundError()
    return retried.value
  }),
)
