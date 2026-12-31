import {
  CheckInStatusSchema,
  CreateCronMonitorInputSchema,
  CreateUptimeMonitorInputSchema,
  CronCheckInSchema,
  CronIncidentSchema,
  CronMonitorEnvSchema,
  CronMonitorSchema,
  MonitorDeliveryRecordSchema,
  UpdateCronMonitorInputSchema,
  UpdateUptimeMonitorInputSchema,
  UptimeCheckSchema,
  UptimeCheckStatusSchema,
  UptimeIncidentSchema,
  UptimeMonitorSchema,
} from "@watchpost/monitors"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

import { Authorization, RequiredScope } from "../authorization.ts"
import {
  DeletedSchema,
  RecentLimitSchema,
  pageQueryFields,
  paginated,
} from "../schema/pagination.ts"
import {
  CronMonitorEnvParamsSchema,
  CronMonitorParamsSchema,
  ProjectParamsSchema,
  UptimeMonitorParamsSchema,
} from "../schema/params.ts"

const listCheckInsQuery = Schema.Struct({
  environment: Schema.optionalKey(Schema.String),
  status: Schema.optionalKey(CheckInStatusSchema),
  ...pageQueryFields,
})

const listIncidentsQuery = Schema.Struct({
  environment: Schema.optionalKey(Schema.String),
  ...pageQueryFields,
})

const listUptimeChecksQuery = Schema.Struct({
  status: Schema.optionalKey(UptimeCheckStatusSchema),
  ...pageQueryFields,
})

const listUptimeIncidentsQuery = Schema.Struct({
  ...pageQueryFields,
})

const deliveriesQuery = Schema.Struct({
  limit: Schema.optionalKey(RecentLimitSchema),
})

export const monitorsGroup = HttpApiGroup.make("monitors")
  .add(
    HttpApiEndpoint.get("listCronMonitors", "/crons", {
      params: ProjectParamsSchema,
      success: Schema.Struct({ monitors: Schema.Array(CronMonitorSchema) }),
    })
      .annotate(RequiredScope, "alert:read")
      .annotate(OpenApi.Summary, "列出定时任务监控"),
    HttpApiEndpoint.post("createCronMonitor", "/crons", {
      params: ProjectParamsSchema,
      payload: CreateCronMonitorInputSchema,
      success: CronMonitorSchema,
    })
      .annotate(RequiredScope, "alert:write")
      .annotate(OpenApi.Summary, "创建定时任务监控"),
    HttpApiEndpoint.get("getCronMonitor", "/crons/:monitorId", {
      params: CronMonitorParamsSchema,
      success: CronMonitorSchema,
    })
      .annotate(RequiredScope, "alert:read")
      .annotate(OpenApi.Summary, "获取定时任务监控"),
    HttpApiEndpoint.put("updateCronMonitor", "/crons/:monitorId", {
      params: CronMonitorParamsSchema,
      payload: UpdateCronMonitorInputSchema,
      success: CronMonitorSchema,
    })
      .annotate(RequiredScope, "alert:write")
      .annotate(OpenApi.Summary, "更新定时任务监控"),
    HttpApiEndpoint.delete("deleteCronMonitor", "/crons/:monitorId", {
      params: CronMonitorParamsSchema,
      success: DeletedSchema,
    })
      .annotate(RequiredScope, "alert:write")
      .annotate(OpenApi.Summary, "删除定时任务监控"),
    HttpApiEndpoint.put("setCronMonitorEnvMuted", "/crons/:monitorId/environments/:environment", {
      params: CronMonitorEnvParamsSchema,
      payload: Schema.Struct({ is_muted: Schema.Boolean }),
      success: CronMonitorEnvSchema,
    })
      .annotate(RequiredScope, "alert:write")
      .annotate(OpenApi.Summary, "设置定时任务环境静音"),
    HttpApiEndpoint.get("listCronCheckIns", "/crons/:monitorId/checkins", {
      params: CronMonitorParamsSchema,
      query: listCheckInsQuery,
      success: paginated("checkins", CronCheckInSchema),
    })
      .annotate(RequiredScope, "alert:read")
      .annotate(OpenApi.Summary, "列出定时任务签到"),
    HttpApiEndpoint.get("listCronIncidents", "/crons/:monitorId/incidents", {
      params: CronMonitorParamsSchema,
      query: listIncidentsQuery,
      success: paginated("incidents", CronIncidentSchema),
    })
      .annotate(RequiredScope, "alert:read")
      .annotate(OpenApi.Summary, "列出定时任务故障"),
    HttpApiEndpoint.get("listCronDeliveries", "/crons/:monitorId/deliveries", {
      params: CronMonitorParamsSchema,
      query: deliveriesQuery,
      success: Schema.Struct({ deliveries: Schema.Array(MonitorDeliveryRecordSchema) }),
    })
      .annotate(RequiredScope, "alert:read")
      .annotate(OpenApi.Summary, "列出定时任务通知投递"),
    HttpApiEndpoint.get("listUptimeMonitors", "/uptime", {
      params: ProjectParamsSchema,
      success: Schema.Struct({ monitors: Schema.Array(UptimeMonitorSchema) }),
    })
      .annotate(RequiredScope, "alert:read")
      .annotate(OpenApi.Summary, "列出 HTTP 拨测监控"),
    HttpApiEndpoint.post("createUptimeMonitor", "/uptime", {
      params: ProjectParamsSchema,
      payload: CreateUptimeMonitorInputSchema,
      success: UptimeMonitorSchema,
    })
      .annotate(RequiredScope, "alert:write")
      .annotate(OpenApi.Summary, "创建 HTTP 拨测监控"),
    HttpApiEndpoint.get("getUptimeMonitor", "/uptime/:monitorId", {
      params: UptimeMonitorParamsSchema,
      success: UptimeMonitorSchema,
    })
      .annotate(RequiredScope, "alert:read")
      .annotate(OpenApi.Summary, "获取 HTTP 拨测监控"),
    HttpApiEndpoint.put("updateUptimeMonitor", "/uptime/:monitorId", {
      params: UptimeMonitorParamsSchema,
      payload: UpdateUptimeMonitorInputSchema,
      success: UptimeMonitorSchema,
    })
      .annotate(RequiredScope, "alert:write")
      .annotate(OpenApi.Summary, "更新 HTTP 拨测监控"),
    HttpApiEndpoint.delete("deleteUptimeMonitor", "/uptime/:monitorId", {
      params: UptimeMonitorParamsSchema,
      success: DeletedSchema,
    })
      .annotate(RequiredScope, "alert:write")
      .annotate(OpenApi.Summary, "删除 HTTP 拨测监控"),
    HttpApiEndpoint.get("listUptimeChecks", "/uptime/:monitorId/checks", {
      params: UptimeMonitorParamsSchema,
      query: listUptimeChecksQuery,
      success: paginated("checks", UptimeCheckSchema),
    })
      .annotate(RequiredScope, "alert:read")
      .annotate(OpenApi.Summary, "列出 HTTP 拨测检查"),
    HttpApiEndpoint.get("listUptimeIncidents", "/uptime/:monitorId/incidents", {
      params: UptimeMonitorParamsSchema,
      query: listUptimeIncidentsQuery,
      success: paginated("incidents", UptimeIncidentSchema),
    })
      .annotate(RequiredScope, "alert:read")
      .annotate(OpenApi.Summary, "列出 HTTP 拨测故障"),
    HttpApiEndpoint.get("listUptimeDeliveries", "/uptime/:monitorId/deliveries", {
      params: UptimeMonitorParamsSchema,
      query: deliveriesQuery,
      success: Schema.Struct({ deliveries: Schema.Array(MonitorDeliveryRecordSchema) }),
    })
      .annotate(RequiredScope, "alert:read")
      .annotate(OpenApi.Summary, "列出 HTTP 拨测通知投递"),
  )
  .prefix("/api/:projectId/monitors")
  .middleware(Authorization)
  .annotate(OpenApi.Title, "监控")
  .annotate(OpenApi.Description, "定时任务与 HTTP 拨测监控及其记录")
