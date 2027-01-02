import { parseWebhookUrl, parseAlertActionSources } from "@watchpost/alerts/db"
import type { AuditAction, AuditTargetType } from "@watchpost/audit"
import { api, type CronMonitorId, type UptimeMonitorId } from "@watchpost/contract"
import {
  CronMonitorStore,
  MonitorNotificationOutbox,
  UptimeMonitorStore,
} from "@watchpost/monitors/db"
import type { Db, TxDb } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { WebhookPolicy } from "../alerts/handler.ts"
import { auditProjectChildMutation } from "../audit/mutation.ts"
import { PageSize, pagedQuery } from "../http/pagination.ts"

const RECENT_DELIVERIES_LIMIT = 30

const monitorResourceHandlers = <
  Id extends CronMonitorId | UptimeMonitorId,
  Monitor extends { readonly id: Id; readonly name: string },
  E1,
  E2,
  E3,
>(
  store: {
    readonly list: (projectId: ProjectId) => Effect.Effect<readonly Monitor[], E1, Db>
    readonly get: (projectId: ProjectId, monitorId: Id) => Effect.Effect<Monitor, E2, Db>
    readonly remove: (
      projectId: ProjectId,
      monitorId: Id,
    ) => Effect.Effect<Pick<Monitor, "id" | "name">, E3, TxDb>
  },
  outbox: MonitorNotificationOutbox["Service"],
  spans: {
    readonly list: string
    readonly get: string
    readonly remove: string
    readonly deliveries: string
    readonly deleteAction: AuditAction
    readonly targetType: AuditTargetType
  },
) => ({
  list: Effect.fn(spans.list)(function* ({
    params: { projectId },
  }: {
    readonly params: { readonly projectId: ProjectId }
  }) {
    return { monitors: yield* store.list(projectId) }
  }),
  get: Effect.fn(spans.get)(function* ({
    params: { projectId, monitorId },
  }: {
    readonly params: { readonly projectId: ProjectId; readonly monitorId: Id }
  }) {
    return yield* store.get(projectId, monitorId)
  }),
  remove: Effect.fn(spans.remove)(function* ({
    params: { projectId, monitorId },
  }: {
    readonly params: { readonly projectId: ProjectId; readonly monitorId: Id }
  }) {
    yield* auditProjectChildMutation(projectId, store.remove(projectId, monitorId), (monitor) => ({
      action: spans.deleteAction,
      targetType: spans.targetType,
      targetId: monitor.id,
      targetLabel: monitor.name,
    }))
    return { deleted: true }
  }),
  listDeliveries: Effect.fn(spans.deliveries)(function* ({
    params: { projectId, monitorId },
    query,
  }: {
    readonly params: { readonly projectId: ProjectId; readonly monitorId: Id }
    readonly query: { readonly limit?: number }
  }) {
    yield* store.get(projectId, monitorId)
    const deliveries = yield* outbox.listByMonitor(
      projectId,
      monitorId,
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
      deleteAction: "cronMonitor.delete",
      targetType: "cronMonitor",
    })
    const uptime = monitorResourceHandlers(uptimeStore, outbox, {
      list: "monitors.listUptime",
      get: "monitors.getUptime",
      remove: "monitors.deleteUptime",
      deliveries: "monitors.listUptimeDeliveries",
      deleteAction: "uptimeMonitor.delete",
      targetType: "uptimeMonitor",
    })

    return handlers.handleAll({
      listCronMonitors: cron.list,

      createCronMonitor: Effect.fn("monitors.createCron")(function* ({
        params: { projectId },
        payload,
      }) {
        const alertActions = yield* parseAlertActionSources(
          payload.alert_actions ?? [],
          webhookPolicy,
        )
        return yield* auditProjectChildMutation(
          projectId,
          cronStore.create(projectId, { ...payload, alert_actions: alertActions }),
          (monitor) => ({
            action: "cronMonitor.create",
            targetType: "cronMonitor",
            targetId: monitor.id,
            targetLabel: monitor.name,
          }),
        )
      }),

      getCronMonitor: cron.get,

      updateCronMonitor: Effect.fn("monitors.updateCron")(function* ({
        params: { projectId, monitorId },
        payload,
      }) {
        const alertActions = yield* parseAlertActionSources(payload.alert_actions, webhookPolicy)
        return yield* auditProjectChildMutation(
          projectId,
          cronStore.update(projectId, monitorId, {
            ...payload,
            alert_actions: alertActions,
          }),
          (monitor) => ({
            action: "cronMonitor.edit",
            targetType: "cronMonitor",
            targetId: monitor.id,
            targetLabel: monitor.name,
          }),
        )
      }),

      deleteCronMonitor: cron.remove,

      setCronMonitorEnvMuted: Effect.fn("monitors.setEnvMuted")(function* ({
        params: { projectId, monitorId, environment },
        payload,
      }) {
        const result = yield* auditProjectChildMutation(
          projectId,
          Effect.gen(function* () {
            const monitor = yield* cronStore.get(projectId, monitorId)
            const muted = yield* cronStore.setEnvironmentMuted(
              projectId,
              monitorId,
              environment,
              payload.is_muted,
            )
            return { monitor, environment: muted }
          }),
          ({ monitor }) => ({
            action: "cronMonitor.mute",
            targetType: "cronMonitor",
            targetId: monitor.id,
            targetLabel: `${monitor.name} · ${environment}`,
          }),
        )
        return result.environment
      }),

      listCronCheckIns: Effect.fn("monitors.listCheckIns")(function* ({
        params: { projectId, monitorId },
        query,
      }) {
        const page = yield* cronStore.listCheckIns(projectId, monitorId, {
          environment: Option.fromUndefinedOr(query.environment),
          status: Option.fromUndefinedOr(query.status),
          ...pagedQuery(query, pageSize),
        })
        return { checkins: page.items, nextCursor: page.nextCursor }
      }),

      listCronIncidents: Effect.fn("monitors.listIncidents")(function* ({
        params: { projectId, monitorId },
        query,
      }) {
        const page = yield* cronStore.listIncidents(projectId, monitorId, {
          environment: Option.fromUndefinedOr(query.environment),
          ...pagedQuery(query, pageSize),
        })
        return { incidents: page.items, nextCursor: page.nextCursor }
      }),

      listCronDeliveries: cron.listDeliveries,

      listUptimeMonitors: uptime.list,

      createUptimeMonitor: Effect.fn("monitors.createUptime")(function* ({
        params: { projectId },
        payload,
      }) {
        yield* parseWebhookUrl(payload.url, webhookPolicy)
        const alertActions = yield* parseAlertActionSources(
          payload.alert_actions ?? [],
          webhookPolicy,
        )
        return yield* auditProjectChildMutation(
          projectId,
          uptimeStore.create(projectId, { ...payload, alert_actions: alertActions }),
          (monitor) => ({
            action: "uptimeMonitor.create",
            targetType: "uptimeMonitor",
            targetId: monitor.id,
            targetLabel: monitor.name,
          }),
        )
      }),

      getUptimeMonitor: uptime.get,

      updateUptimeMonitor: Effect.fn("monitors.updateUptime")(function* ({
        params: { projectId, monitorId },
        payload,
      }) {
        yield* parseWebhookUrl(payload.url, webhookPolicy)
        const alertActions = yield* parseAlertActionSources(payload.alert_actions, webhookPolicy)
        return yield* auditProjectChildMutation(
          projectId,
          uptimeStore.update(projectId, monitorId, {
            ...payload,
            alert_actions: alertActions,
          }),
          (monitor) => ({
            action: "uptimeMonitor.edit",
            targetType: "uptimeMonitor",
            targetId: monitor.id,
            targetLabel: monitor.name,
          }),
        )
      }),

      deleteUptimeMonitor: uptime.remove,

      listUptimeChecks: Effect.fn("monitors.listUptimeChecks")(function* ({
        params: { projectId, monitorId },
        query,
      }) {
        const page = yield* uptimeStore.listChecks(projectId, monitorId, {
          status: Option.fromUndefinedOr(query.status),
          ...pagedQuery(query, pageSize),
        })
        return { checks: page.items, nextCursor: page.nextCursor }
      }),

      listUptimeIncidents: Effect.fn("monitors.listUptimeIncidents")(function* ({
        params: { projectId, monitorId },
        query,
      }) {
        const page = yield* uptimeStore.listIncidents(projectId, monitorId, {
          ...pagedQuery(query, pageSize),
        })
        return { incidents: page.items, nextCursor: page.nextCursor }
      }),

      listUptimeDeliveries: uptime.listDeliveries,
    })
  }),
)
