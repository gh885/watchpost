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
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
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
    }),
    HttpApiEndpoint.post("createCronMonitor", "/crons", {
      params: ProjectParamsSchema,
      payload: CreateCronMonitorInputSchema,
      success: CronMonitorSchema,
    }),
    HttpApiEndpoint.get("getCronMonitor", "/crons/:monitorId", {
      params: CronMonitorParamsSchema,
      success: CronMonitorSchema,
    }),
    HttpApiEndpoint.put("updateCronMonitor", "/crons/:monitorId", {
      params: CronMonitorParamsSchema,
      payload: UpdateCronMonitorInputSchema,
      success: CronMonitorSchema,
    }),
    HttpApiEndpoint.delete("deleteCronMonitor", "/crons/:monitorId", {
      params: CronMonitorParamsSchema,
      success: DeletedSchema,
    }),
    HttpApiEndpoint.put("setCronMonitorEnvMuted", "/crons/:monitorId/environments/:environment", {
      params: CronMonitorEnvParamsSchema,
      payload: Schema.Struct({ is_muted: Schema.Boolean }),
      success: CronMonitorEnvSchema,
    }),
    HttpApiEndpoint.get("listCronCheckIns", "/crons/:monitorId/checkins", {
      params: CronMonitorParamsSchema,
      query: listCheckInsQuery,
      success: paginated("checkins", CronCheckInSchema),
    }),
    HttpApiEndpoint.get("listCronIncidents", "/crons/:monitorId/incidents", {
      params: CronMonitorParamsSchema,
      query: listIncidentsQuery,
      success: paginated("incidents", CronIncidentSchema),
    }),
    HttpApiEndpoint.get("listCronDeliveries", "/crons/:monitorId/deliveries", {
      params: CronMonitorParamsSchema,
      query: deliveriesQuery,
      success: Schema.Struct({ deliveries: Schema.Array(MonitorDeliveryRecordSchema) }),
    }),
    HttpApiEndpoint.get("listUptimeMonitors", "/uptime", {
      params: ProjectParamsSchema,
      success: Schema.Struct({ monitors: Schema.Array(UptimeMonitorSchema) }),
    }),
    HttpApiEndpoint.post("createUptimeMonitor", "/uptime", {
      params: ProjectParamsSchema,
      payload: CreateUptimeMonitorInputSchema,
      success: UptimeMonitorSchema,
    }),
    HttpApiEndpoint.get("getUptimeMonitor", "/uptime/:monitorId", {
      params: UptimeMonitorParamsSchema,
      success: UptimeMonitorSchema,
    }),
    HttpApiEndpoint.put("updateUptimeMonitor", "/uptime/:monitorId", {
      params: UptimeMonitorParamsSchema,
      payload: UpdateUptimeMonitorInputSchema,
      success: UptimeMonitorSchema,
    }),
    HttpApiEndpoint.delete("deleteUptimeMonitor", "/uptime/:monitorId", {
      params: UptimeMonitorParamsSchema,
      success: DeletedSchema,
    }),
    HttpApiEndpoint.get("listUptimeChecks", "/uptime/:monitorId/checks", {
      params: UptimeMonitorParamsSchema,
      query: listUptimeChecksQuery,
      success: paginated("checks", UptimeCheckSchema),
    }),
    HttpApiEndpoint.get("listUptimeIncidents", "/uptime/:monitorId/incidents", {
      params: UptimeMonitorParamsSchema,
      query: listUptimeIncidentsQuery,
      success: paginated("incidents", UptimeIncidentSchema),
    }),
    HttpApiEndpoint.get("listUptimeDeliveries", "/uptime/:monitorId/deliveries", {
      params: UptimeMonitorParamsSchema,
      query: deliveriesQuery,
      success: Schema.Struct({ deliveries: Schema.Array(MonitorDeliveryRecordSchema) }),
    }),
  )
  .prefix("/api/:projectId/monitors")
  .middleware(Authorization)
