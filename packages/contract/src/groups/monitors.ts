import {
  CheckInStatusSchema,
  CreateCronMonitorInputSchema,
  CronCheckInSchema,
  CronIncidentSchema,
  CronMonitorEnvSchema,
  CronMonitorSchema,
  MonitorDeliveryRecordSchema,
  UpdateCronMonitorInputSchema,
} from "@watchpost/monitors"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { DeletedSchema, pageQueryFields, paginated } from "../schema/pagination.ts"
import {
  CronMonitorEnvParamsSchema,
  CronMonitorParamsSchema,
  ProjectParamsSchema,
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

const deliveriesQuery = Schema.Struct({
  limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
})

export const monitorsGroup = HttpApiGroup.make("monitors")
  .add(
    HttpApiEndpoint.get("listCronMonitors", "/", {
      params: ProjectParamsSchema,
      success: Schema.Struct({ monitors: Schema.Array(CronMonitorSchema) }),
    }),
    HttpApiEndpoint.post("createCronMonitor", "/", {
      params: ProjectParamsSchema,
      payload: CreateCronMonitorInputSchema,
      success: CronMonitorSchema,
    }),
    HttpApiEndpoint.get("getCronMonitor", "/:monitorId", {
      params: CronMonitorParamsSchema,
      success: CronMonitorSchema,
    }),
    HttpApiEndpoint.put("updateCronMonitor", "/:monitorId", {
      params: CronMonitorParamsSchema,
      payload: UpdateCronMonitorInputSchema,
      success: CronMonitorSchema,
    }),
    HttpApiEndpoint.delete("deleteCronMonitor", "/:monitorId", {
      params: CronMonitorParamsSchema,
      success: DeletedSchema,
    }),
    HttpApiEndpoint.put("setCronMonitorEnvMuted", "/:monitorId/environments/:environment", {
      params: CronMonitorEnvParamsSchema,
      payload: Schema.Struct({ is_muted: Schema.Boolean }),
      success: CronMonitorEnvSchema,
    }),
    HttpApiEndpoint.get("listCronCheckIns", "/:monitorId/checkins", {
      params: CronMonitorParamsSchema,
      query: listCheckInsQuery,
      success: paginated("checkins", CronCheckInSchema),
    }),
    HttpApiEndpoint.get("listCronIncidents", "/:monitorId/incidents", {
      params: CronMonitorParamsSchema,
      query: listIncidentsQuery,
      success: paginated("incidents", CronIncidentSchema),
    }),
    HttpApiEndpoint.get("listCronDeliveries", "/:monitorId/deliveries", {
      params: CronMonitorParamsSchema,
      query: deliveriesQuery,
      success: Schema.Struct({ deliveries: Schema.Array(MonitorDeliveryRecordSchema) }),
    }),
  )
  .prefix("/api/:projectId/monitors/crons")
  .middleware(Authorization)
