import { NotFoundError } from "@watchpost/failure"
import {
  atDatabase,
  decodeRow,
  decodeRows,
  epochOf,
  epochOfNullable,
  type Queryable,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, eq } from "drizzle-orm"
import { createSelectSchema } from "drizzle-orm/effect-schema"
import { Effect, Schema } from "effect"

import {
  UptimeCheckSchema,
  UptimeIncidentSchema,
  UptimeMonitorIdSchema,
  UptimeMonitorSchema,
  type UptimeMonitorId,
} from "./model.ts"
import { uptimeChecks, uptimeIncidents, uptimeMonitors } from "./schema.ts"

export const decodeMonitor = decodeRow(UptimeMonitorSchema)
export const decodeMonitors = decodeRows(UptimeMonitorSchema)
export const decodeChecks = decodeRows(UptimeCheckSchema)
export const decodeIncidents = decodeRows(UptimeIncidentSchema)
const removedMonitorRow = createSelectSchema(uptimeMonitors, { id: UptimeMonitorIdSchema })

export const decodeRemovedMonitor = decodeRow(
  Schema.Struct({ id: removedMonitorRow.fields.id, name: removedMonitorRow.fields.name }),
)

export const uptimeMonitorProjection = {
  id: uptimeMonitors.id,
  project_id: uptimeMonitors.projectId,
  name: uptimeMonitors.name,
  url: uptimeMonitors.url,
  method: uptimeMonitors.method,
  headers: uptimeMonitors.headers,
  body: uptimeMonitors.body,
  interval_seconds: uptimeMonitors.intervalSeconds,
  timeout_ms: uptimeMonitors.timeoutMs,
  expected_status: uptimeMonitors.expectedStatus,
  body_contains: uptimeMonitors.bodyContains,
  follow_redirects: uptimeMonitors.followRedirects,
  environment: uptimeMonitors.environment,
  status: uptimeMonitors.status,
  uptime_status: uptimeMonitors.uptimeStatus,
  is_muted: uptimeMonitors.isMuted,
  downtime_threshold: uptimeMonitors.downtimeThreshold,
  recovery_threshold: uptimeMonitors.recoveryThreshold,
  alert_actions: uptimeMonitors.alertActions,
  last_check_at: epochOfNullable(uptimeMonitors.lastCheckAt),
  next_check_at: epochOfNullable(uptimeMonitors.nextCheckAt),
  last_status_code: uptimeMonitors.lastStatusCode,
  last_duration_ms: uptimeMonitors.lastDurationMs,
  created_at: epochOf(uptimeMonitors.createdAt),
  updated_at: epochOf(uptimeMonitors.updatedAt),
}

export const uptimeCheckProjection = {
  id: uptimeChecks.id,
  project_id: uptimeChecks.projectId,
  monitor_id: uptimeChecks.monitorId,
  status: uptimeChecks.status,
  reason: uptimeChecks.reason,
  http_status_code: uptimeChecks.httpStatusCode,
  duration_ms: uptimeChecks.durationMs,
  error_message: uptimeChecks.errorMessage,
  checked_at: epochOf(uptimeChecks.checkedAt),
}

export const uptimeIncidentProjection = {
  id: uptimeIncidents.id,
  project_id: uptimeIncidents.projectId,
  monitor_id: uptimeIncidents.monitorId,
  starting_check_id: uptimeIncidents.startingCheckId,
  resolving_check_id: uptimeIncidents.resolvingCheckId,
  starting_timestamp: epochOf(uptimeIncidents.startingTimestamp),
  last_successful_timestamp: epochOfNullable(uptimeIncidents.lastSuccessfulTimestamp),
  resolved_at: epochOfNullable(uptimeIncidents.resolvedAt),
}

export const uptimeTarget = (projectId: ProjectId, monitorId: UptimeMonitorId) =>
  and(eq(uptimeMonitors.projectId, projectId), eq(uptimeMonitors.id, monitorId))

export const requireUptimeMonitor = Effect.fnUntraced(function* (
  db: Queryable,
  projectId: ProjectId,
  monitorId: UptimeMonitorId,
) {
  const [found] = yield* db
    .select({
      id: uptimeMonitors.id,
      status: uptimeMonitors.status,
      nextCheckAt: uptimeMonitors.nextCheckAt,
    })
    .from(uptimeMonitors)
    .where(uptimeTarget(projectId, monitorId))
    .limit(1)
    .pipe(atDatabase)
  if (found === undefined) return yield* new NotFoundError()
  return found
})
