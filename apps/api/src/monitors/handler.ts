import { parseAlertActions, parseWebhookUrl } from "@watchpost/alerts/service"
import type { AuditAction, AuditTargetType } from "@watchpost/audit"
import { CurrentProject, api, type CronMonitorId, type UptimeMonitorId } from "@watchpost/contract"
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
import { auditMutation } from "../audit/mutation.ts"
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
    ) => Effect.Effect<Pick<Monitor, "id" | "name">, E3, Db>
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
  list: Effect.fn(spans.list)(function* () {
    const projectId = yield* CurrentProject
    return { monitors: yield* store.list(projectId) }
  }),
  get: Effect.fn(spans.get)(function* ({
    params,
  }: {
    readonly params: { readonly monitorId: Id }
  }) {
    const projectId = yield* CurrentProject
    yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
    return yield* store.get(projectId, params.monitorId)
  }),
  remove: Effect.fn(spans.remove)(function* ({
    params,
  }: {
    readonly params: { readonly monitorId: Id }
  }) {
    const projectId = yield* CurrentProject
    yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
    yield* auditMutation(store.remove(projectId, params.monitorId), (monitor) => ({
      action: spans.deleteAction,
      targetType: spans.targetType,
      targetId: monitor.id,
      targetLabel: monitor.name,
    }))
    return { deleted: true }
  }),
  listDeliveries: Effect.fn(spans.deliveries)(function* ({
    params,
    query,
  }: {
    readonly params: { readonly monitorId: Id }
    readonly query: { readonly limit?: number }
  }) {
    const projectId = yield* CurrentProject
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

    const parseAlertActionSources = (actions: Parameters<typeof parseAlertActions>[0]) =>
      parseAlertActions(actions, webhookPolicy).pipe(
        Effect.map((parsed) => parsed.map((action) => action.source)),
      )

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

      createCronMonitor: Effect.fn("monitors.createCron")(function* ({ payload }) {
        const projectId = yield* CurrentProject
        const alertActions = yield* parseAlertActionSources(payload.alert_actions ?? [])
        return yield* auditMutation(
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

      updateCronMonitor: Effect.fn("monitors.updateCron")(function* ({ params, payload }) {
        const projectId = yield* CurrentProject
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        const alertActions = yield* parseAlertActionSources(payload.alert_actions)
        return yield* auditMutation(
          cronStore.update(projectId, params.monitorId, {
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

      setCronMonitorEnvMuted: Effect.fn("monitors.setEnvMuted")(function* ({ params, payload }) {
        const projectId = yield* CurrentProject
        yield* Effect.annotateCurrentSpan({
          monitorId: params.monitorId,
          environment: params.environment,
        })
        const result = yield* auditMutation(
          Effect.gen(function* () {
            const monitor = yield* cronStore.get(projectId, params.monitorId)
            const environment = yield* cronStore.setEnvironmentMuted(
              projectId,
              params.monitorId,
              params.environment,
              payload.is_muted,
            )
            return { monitor, environment }
          }),
          ({ monitor }) => ({
            action: "cronMonitor.mute",
            targetType: "cronMonitor",
            targetId: monitor.id,
            targetLabel: `${monitor.name} · ${params.environment}`,
          }),
        )
        return result.environment
      }),

      listCronCheckIns: Effect.fn("monitors.listCheckIns")(function* ({ params, query }) {
        const projectId = yield* CurrentProject
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        const page = yield* cronStore.listCheckIns(projectId, params.monitorId, {
          environment: Option.fromUndefinedOr(query.environment),
          status: Option.fromUndefinedOr(query.status),
          ...pagedQuery(query, pageSize),
        })
        return { checkins: page.items, nextCursor: page.nextCursor }
      }),

      listCronIncidents: Effect.fn("monitors.listIncidents")(function* ({ params, query }) {
        const projectId = yield* CurrentProject
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        const page = yield* cronStore.listIncidents(projectId, params.monitorId, {
          environment: Option.fromUndefinedOr(query.environment),
          ...pagedQuery(query, pageSize),
        })
        return { incidents: page.items, nextCursor: page.nextCursor }
      }),

      listCronDeliveries: cron.listDeliveries,

      listUptimeMonitors: uptime.list,

      createUptimeMonitor: Effect.fn("monitors.createUptime")(function* ({ payload }) {
        const projectId = yield* CurrentProject
        yield* parseWebhookUrl(payload.url, webhookPolicy)
        const alertActions = yield* parseAlertActionSources(payload.alert_actions ?? [])
        return yield* auditMutation(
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

      updateUptimeMonitor: Effect.fn("monitors.updateUptime")(function* ({ params, payload }) {
        const projectId = yield* CurrentProject
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        yield* parseWebhookUrl(payload.url, webhookPolicy)
        const alertActions = yield* parseAlertActionSources(payload.alert_actions)
        return yield* auditMutation(
          uptimeStore.update(projectId, params.monitorId, {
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

      listUptimeChecks: Effect.fn("monitors.listUptimeChecks")(function* ({ params, query }) {
        const projectId = yield* CurrentProject
        yield* Effect.annotateCurrentSpan({ monitorId: params.monitorId })
        const page = yield* uptimeStore.listChecks(projectId, params.monitorId, {
          status: Option.fromUndefinedOr(query.status),
          ...pagedQuery(query, pageSize),
        })
        return { checks: page.items, nextCursor: page.nextCursor }
      }),

      listUptimeIncidents: Effect.fn("monitors.listUptimeIncidents")(function* ({ params, query }) {
        const projectId = yield* CurrentProject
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
