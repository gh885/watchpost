import { validateAlertActions, validateWebhookUrl } from "@watchpost/alerts/service"
import { api, type CronMonitorId, type UptimeMonitorId } from "@watchpost/contract"
import {
  CronMonitorStore,
  MonitorNotificationOutbox,
  UptimeMonitorStore,
} from "@watchpost/monitors/service"
import type { Db } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { WebhookPolicy } from "../alerts/handler.ts"
import { requireProject } from "../auth/scopes.ts"
import { PageSize, pagedQuery } from "../http/pagination.ts"

const RECENT_DELIVERIES_LIMIT = 30
const opt = Option.fromUndefinedOr

const monitorResourceHandlers = <Id extends CronMonitorId | UptimeMonitorId, Monitor, E1, E2, E3>(
  store: {
    readonly list: (projectId: ProjectId) => Effect.Effect<readonly Monitor[], E1, Db>
    readonly get: (projectId: ProjectId, monitorId: Id) => Effect.Effect<Monitor, E2, Db>
    readonly remove: (projectId: ProjectId, monitorId: Id) => Effect.Effect<void, E3, Db>
  },
  outbox: MonitorNotificationOutbox["Service"],
  spans: {
    readonly list: string
    readonly get: string
    readonly remove: string
    readonly deliveries: string
  },
) => ({
  list: Effect.fn(spans.list)(function* () {
    const projectId = yield* requireProject("alert:read")
    return { monitors: yield* store.list(projectId) }
  }),
  get: Effect.fn(spans.get)(function* ({
    params,
  }: {
    readonly params: { readonly monitorId: Id }
  }) {
    const projectId = yield* requireProject("alert:read")
    yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
    return yield* store.get(projectId, params.monitorId)
  }),
  remove: Effect.fn(spans.remove)(function* ({
    params,
  }: {
    readonly params: { readonly monitorId: Id }
  }) {
    const projectId = yield* requireProject("alert:write")
    yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
    yield* store.remove(projectId, params.monitorId)
    return { deleted: true }
  }),
  listDeliveries: Effect.fn(spans.deliveries)(function* ({
    params,
    query,
  }: {
    readonly params: { readonly monitorId: Id }
    readonly query: { readonly limit?: number }
  }) {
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

export const monitorsHandlers = HttpApiBuilder.group(api, "monitors", (handlers) =>
  Effect.gen(function* () {
    const cronStore = yield* CronMonitorStore
    const uptimeStore = yield* UptimeMonitorStore
    const outbox = yield* MonitorNotificationOutbox
    const webhookPolicy = yield* WebhookPolicy
    const pageSize = yield* PageSize

    const cron = monitorResourceHandlers(cronStore, outbox, {
      list: "monitors.listCrons",
      get: "monitors.getCron",
      remove: "monitors.deleteCron",
      deliveries: "monitors.listDeliveries",
    })
    const uptime = monitorResourceHandlers(uptimeStore, outbox, {
      list: "monitors.listUptime",
      get: "monitors.getUptime",
      remove: "monitors.deleteUptime",
      deliveries: "monitors.listUptimeDeliveries",
    })

    return handlers.handleAll({
      listCronMonitors: cron.list,

      createCronMonitor: Effect.fn("monitors.createCron")(function* ({ payload }) {
        const projectId = yield* requireProject("alert:write")
        yield* validateAlertActions(payload.alert_actions ?? [], webhookPolicy)
        return yield* cronStore.create(projectId, payload)
      }),

      getCronMonitor: cron.get,

      updateCronMonitor: Effect.fn("monitors.updateCron")(function* ({ params, payload }) {
        const projectId = yield* requireProject("alert:write")
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        yield* validateAlertActions(payload.alert_actions, webhookPolicy)
        return yield* cronStore.update(projectId, params.monitorId, payload)
      }),

      deleteCronMonitor: cron.remove,

      setCronMonitorEnvMuted: Effect.fn("monitors.setEnvMuted")(function* ({ params, payload }) {
        const projectId = yield* requireProject("alert:write")
        yield* Effect.annotateCurrentSpan({
          monitorId: params.monitorId,
          environment: params.environment,
        })
        return yield* cronStore.setEnvironmentMuted(
          projectId,
          params.monitorId,
          params.environment,
          payload.is_muted,
        )
      }),

      listCronCheckIns: Effect.fn("monitors.listCheckIns")(function* ({ params, query }) {
        const projectId = yield* requireProject("alert:read")
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        const page = yield* cronStore.listCheckIns(projectId, params.monitorId, {
          environment: opt(query.environment),
          status: opt(query.status),
          ...pagedQuery(query, pageSize),
        })
        return { checkins: page.items, nextCursor: page.nextCursor }
      }),

      listCronIncidents: Effect.fn("monitors.listIncidents")(function* ({ params, query }) {
        const projectId = yield* requireProject("alert:read")
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        const page = yield* cronStore.listIncidents(projectId, params.monitorId, {
          environment: opt(query.environment),
          ...pagedQuery(query, pageSize),
        })
        return { incidents: page.items, nextCursor: page.nextCursor }
      }),

      listCronDeliveries: cron.listDeliveries,

      listUptimeMonitors: uptime.list,

      createUptimeMonitor: Effect.fn("monitors.createUptime")(function* ({ payload }) {
        const projectId = yield* requireProject("alert:write")
        yield* validateWebhookUrl(payload.url, webhookPolicy)
        yield* validateAlertActions(payload.alert_actions ?? [], webhookPolicy)
        return yield* uptimeStore.create(projectId, payload)
      }),

      getUptimeMonitor: uptime.get,

      updateUptimeMonitor: Effect.fn("monitors.updateUptime")(function* ({ params, payload }) {
        const projectId = yield* requireProject("alert:write")
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        yield* validateWebhookUrl(payload.url, webhookPolicy)
        yield* validateAlertActions(payload.alert_actions, webhookPolicy)
        return yield* uptimeStore.update(projectId, params.monitorId, payload)
      }),

      deleteUptimeMonitor: uptime.remove,

      listUptimeChecks: Effect.fn("monitors.listUptimeChecks")(function* ({ params, query }) {
        const projectId = yield* requireProject("alert:read")
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        const page = yield* uptimeStore.listChecks(projectId, params.monitorId, {
          status: opt(query.status),
          ...pagedQuery(query, pageSize),
        })
        return { checks: page.items, nextCursor: page.nextCursor }
      }),

      listUptimeIncidents: Effect.fn("monitors.listUptimeIncidents")(function* ({ params, query }) {
        const projectId = yield* requireProject("alert:read")
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        const page = yield* uptimeStore.listIncidents(projectId, params.monitorId, {
          ...pagedQuery(query, pageSize),
        })
        return { incidents: page.items, nextCursor: page.nextCursor }
      }),

      listUptimeDeliveries: uptime.listDeliveries,
    })
  }),
)
