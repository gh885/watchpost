import type { AlertActionSchema } from "@watchpost/alerts"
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
import { and, eq, inArray } from "drizzle-orm"
import { Effect } from "effect"

import {
  CronCheckInSchema,
  CronIncidentSchema,
  CronMonitorEnvSchema,
  CronMonitorSchema,
  type CronMonitorConfig,
  type CronMonitorId,
} from "./model.ts"
import { cronCheckIns, cronIncidents, cronMonitorEnvironments, cronMonitors } from "./schema.ts"

const decodeMonitor = decodeRow(CronMonitorSchema)
export const decodeEnv = decodeRow(CronMonitorEnvSchema)
const decodeEnvs = decodeRows(CronMonitorEnvSchema)
export const decodeCheckIn = decodeRow(CronCheckInSchema)
export const decodeCheckIns = decodeRows(CronCheckInSchema)
export const decodeIncidents = decodeRows(CronIncidentSchema)

export const monitorProjection = {
  id: cronMonitors.id,
  project_id: cronMonitors.projectId,
  slug: cronMonitors.slug,
  name: cronMonitors.name,
  status: cronMonitors.status,
  is_upserting: cronMonitors.isUpserting,
  is_muted: cronMonitors.isMuted,
  config: cronMonitors.config,
  alert_actions: cronMonitors.alertActions,
  created_at: epochOf(cronMonitors.createdAt),
  updated_at: epochOf(cronMonitors.updatedAt),
}

export const envProjection = {
  id: cronMonitorEnvironments.id,
  monitor_id: cronMonitorEnvironments.monitorId,
  environment: cronMonitorEnvironments.environment,
  status: cronMonitorEnvironments.status,
  is_muted: cronMonitorEnvironments.isMuted,
  last_checkin: epochOfNullable(cronMonitorEnvironments.lastCheckin),
  next_checkin: epochOfNullable(cronMonitorEnvironments.nextCheckin),
  next_checkin_latest: epochOfNullable(cronMonitorEnvironments.nextCheckinLatest),
  created_at: epochOf(cronMonitorEnvironments.createdAt),
}

export const checkInProjection = {
  id: cronCheckIns.id,
  guid: cronCheckIns.guid,
  project_id: cronCheckIns.projectId,
  monitor_id: cronCheckIns.monitorId,
  monitor_environment_id: cronCheckIns.monitorEnvironmentId,
  environment: cronCheckIns.environment,
  status: cronCheckIns.status,
  duration_ms: cronCheckIns.durationMs,
  expected_time: epochOfNullable(cronCheckIns.expectedTime),
  timeout_at: epochOfNullable(cronCheckIns.timeoutAt),
  trace_id: cronCheckIns.traceId,
  release: cronCheckIns.release,
  date_added: epochOf(cronCheckIns.dateAdded),
  date_updated: epochOf(cronCheckIns.dateUpdated),
}

export const incidentProjection = {
  id: cronIncidents.id,
  project_id: cronIncidents.projectId,
  monitor_id: cronIncidents.monitorId,
  monitor_environment_id: cronIncidents.monitorEnvironmentId,
  environment: cronIncidents.environment,
  starting_checkin_id: cronIncidents.startingCheckinId,
  resolving_checkin_id: cronIncidents.resolvingCheckinId,
  starting_timestamp: epochOf(cronIncidents.startingTimestamp),
  last_successful_timestamp: epochOfNullable(cronIncidents.lastSuccessfulTimestamp),
  resolved_at: epochOfNullable(cronIncidents.resolvedAt),
}

export const hydrateMonitors = Effect.fnUntraced(function* (
  db: Queryable,
  rows: readonly {
    readonly id: string
    readonly project_id: string
    readonly slug: string
    readonly name: string
    readonly status: string
    readonly is_upserting: boolean
    readonly is_muted: boolean
    readonly config: CronMonitorConfig
    readonly alert_actions: readonly (typeof AlertActionSchema.Encoded)[]
    readonly created_at: number
    readonly updated_at: number
  }[],
) {
  if (rows.length === 0) return [] as readonly (typeof CronMonitorSchema.Type)[]
  const ids = rows.map((row) => row.id)
  const envRows = yield* db
    .select(envProjection)
    .from(cronMonitorEnvironments)
    .where(inArray(cronMonitorEnvironments.monitorId, ids))
    .orderBy(cronMonitorEnvironments.environment)
    .pipe(atDatabase)
  const decodedEnvs = yield* decodeEnvs(envRows)
  const byMonitor = new Map<string, (typeof CronMonitorEnvSchema.Type)[]>()
  for (const env of decodedEnvs) {
    const list = byMonitor.get(env.monitor_id)
    if (list === undefined) byMonitor.set(env.monitor_id, [env])
    else list.push(env)
  }
  const result: (typeof CronMonitorSchema.Type)[] = []
  for (const row of rows) {
    result.push(
      yield* decodeMonitor({
        ...row,
        environments: byMonitor.get(row.id) ?? [],
      }),
    )
  }
  return result
})

export const monitorTarget = (projectId: ProjectId, monitorId: CronMonitorId) =>
  and(eq(cronMonitors.projectId, projectId), eq(cronMonitors.id, monitorId))

export const hydrateOneMonitor = Effect.fnUntraced(function* (
  db: Queryable,
  row: Parameters<typeof hydrateMonitors>[1][number] | undefined,
) {
  if (row === undefined) return yield* new NotFoundError()
  const [hydrated] = yield* hydrateMonitors(db, [row])
  if (hydrated === undefined) return yield* new NotFoundError()
  return hydrated
})

export const requireMonitorExists = Effect.fnUntraced(function* (
  db: Queryable,
  projectId: ProjectId,
  monitorId: CronMonitorId,
) {
  const [found] = yield* db
    .select({ id: cronMonitors.id })
    .from(cronMonitors)
    .where(monitorTarget(projectId, monitorId))
    .limit(1)
    .pipe(atDatabase)
  if (found === undefined) return yield* new NotFoundError()
  return found.id
})
