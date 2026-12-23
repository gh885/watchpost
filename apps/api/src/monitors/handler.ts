import { api } from "@watchpost/contract"
import { CronMonitorStore, MonitorNotificationOutbox } from "@watchpost/monitors/service"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { WebhookPolicy, validateAlertActions } from "../alerts/handler.ts"
import { requireProject } from "../auth/scopes.ts"
import { PageSize, pagedQuery } from "../http/pagination.ts"

const RECENT_DELIVERIES_LIMIT = 30
const opt = Option.fromUndefinedOr

export const monitorsHandlers = HttpApiBuilder.group(api, "monitors", (handlers) =>
  Effect.gen(function* () {
    const store = yield* CronMonitorStore
    const outbox = yield* MonitorNotificationOutbox
    const webhookPolicy = yield* WebhookPolicy
    const pageSize = yield* PageSize

    return handlers.handleAll({
      listCronMonitors: Effect.fn("monitors.listCrons")(function* () {
        const projectId = yield* requireProject("alert:read")
        return { monitors: yield* store.list(projectId) }
      }),

      createCronMonitor: Effect.fn("monitors.createCron")(function* ({ payload }) {
        const projectId = yield* requireProject("alert:write")
        if (payload.alert_actions !== undefined && payload.alert_actions.length > 0) {
          yield* validateAlertActions(payload.alert_actions, webhookPolicy)
        }
        return yield* store.create(projectId, payload)
      }),

      getCronMonitor: Effect.fn("monitors.getCron")(function* ({ params }) {
        const projectId = yield* requireProject("alert:read")
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        return yield* store.get(projectId, params.monitorId)
      }),

      updateCronMonitor: Effect.fn("monitors.updateCron")(function* ({ params, payload }) {
        const projectId = yield* requireProject("alert:write")
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        yield* validateAlertActions(payload.alert_actions, webhookPolicy)
        return yield* store.update(projectId, params.monitorId, payload)
      }),

      deleteCronMonitor: Effect.fn("monitors.deleteCron")(function* ({ params }) {
        const projectId = yield* requireProject("alert:write")
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        yield* store.remove(projectId, params.monitorId)
        return { deleted: true }
      }),

      setCronMonitorEnvMuted: Effect.fn("monitors.setEnvMuted")(function* ({ params, payload }) {
        const projectId = yield* requireProject("alert:write")
        yield* Effect.annotateCurrentSpan({
          monitorId: params.monitorId,
          environment: params.environment,
        })
        return yield* store.setEnvironmentMuted(
          projectId,
          params.monitorId,
          params.environment,
          payload.is_muted,
        )
      }),

      listCronCheckIns: Effect.fn("monitors.listCheckIns")(function* ({ params, query }) {
        const projectId = yield* requireProject("alert:read")
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        const page = yield* store.listCheckIns(projectId, params.monitorId, {
          environment: opt(query.environment),
          status: opt(query.status),
          ...pagedQuery(query, pageSize),
        })
        return { checkins: page.items, nextCursor: page.nextCursor }
      }),

      listCronIncidents: Effect.fn("monitors.listIncidents")(function* ({ params, query }) {
        const projectId = yield* requireProject("alert:read")
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        const page = yield* store.listIncidents(projectId, params.monitorId, {
          environment: opt(query.environment),
          ...pagedQuery(query, pageSize),
        })
        return { incidents: page.items, nextCursor: page.nextCursor }
      }),

      listCronDeliveries: Effect.fn("monitors.listDeliveries")(function* ({ params, query }) {
        const projectId = yield* requireProject("alert:read")
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        yield* store.get(projectId, params.monitorId)
        const deliveries = yield* outbox.listByMonitor(
          projectId,
          params.monitorId,
          query.limit ?? RECENT_DELIVERIES_LIMIT,
        )
        return { deliveries }
      }),
    })
  }),
)
