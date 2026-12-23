import { AlertActionSchema, type AlertAction } from "@watchpost/alerts"
import {
  atDatabase,
  atDecode,
  decodeRow,
  decodeRows,
  epochOf,
  epochOfNullable,
  slicePage,
  toDate,
  type Queryable,
} from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects"
import { and, desc, eq, gt, inArray, isNull, lte, ne } from "drizzle-orm"
import { Effect, Schema } from "effect"

import {
  MONITOR_NOTIFICATION_PAYLOAD_VERSION,
  type MonitorNotificationEvent,
} from "../../notifications/model.ts"
import { enqueueMonitorNotifications } from "../../notifications/postgres.ts"
import {
  CronCheckInIdSchema,
  CronCheckInSchema,
  CronIncidentIdSchema,
  CronIncidentSchema,
  CronMonitorConfigSchema,
  CronMonitorEnvSchema,
  CronMonitorIdSchema,
  CronMonitorSchema,
  type CheckInStatus,
  type CronEnvStatus,
  type CronMonitorConfig,
  type CronMonitorId,
} from "../model.ts"
import { computeNextCheckin } from "../schedule.ts"
import { cronCheckIns, cronIncidents, cronMonitorEnvironments, cronMonitors } from "../tables.ts"

const decodeMonitor = decodeRow(CronMonitorSchema)
export const decodeEnv = decodeRow(CronMonitorEnvSchema)
const decodeEnvs = decodeRows(CronMonitorEnvSchema)
export const decodeCheckIn = decodeRow(CronCheckInSchema)
export const decodeCheckIns = decodeRows(CronCheckInSchema)
export const decodeIncidents = decodeRows(CronIncidentSchema)
const decodeActions = Schema.decodeUnknownEffect(Schema.Array(AlertActionSchema))
const decodeConfig = Schema.decodeUnknownEffect(CronMonitorConfigSchema)
const decodeMonitorId = Schema.decodeUnknownEffect(CronMonitorIdSchema)
const decodeProjectId = Schema.decodeUnknownEffect(ProjectIdSchema)
const decodeIncidentId = Schema.decodeUnknownEffect(CronIncidentIdSchema)
const decodeCheckInId = Schema.decodeUnknownEffect(CronCheckInIdSchema)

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

const msRowCursor = (row: { readonly cursorAt: number; readonly id: string }) => ({
  timestamp: row.cursorAt,
  id: row.id,
})

export const decodeCursorPage = <
  R extends { readonly cursorAt: number; readonly id: string },
  T,
  E,
>(
  rows: readonly R[],
  limit: number,
  decode: (items: readonly R[]) => Effect.Effect<readonly T[], E>,
) =>
  Effect.gen(function* () {
    const page = slicePage(rows, limit, msRowCursor)
    return {
      items: yield* decode(page.items),
      nextCursor: page.nextCursor,
    }
  })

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

export type LockedMonitorContext = {
  readonly monitorId: CronMonitorId
  readonly projectId: ProjectId
  readonly slug: string
  readonly name: string
  readonly monitorMuted: boolean
  readonly config: CronMonitorConfig
  readonly alertActions: readonly AlertAction[]
  readonly envId: string
  readonly environment: string
  readonly envStatus: CronEnvStatus
  readonly envMuted: boolean
  readonly lastCheckin: number | null
}

const dispatchMonitorEvent = Effect.fnUntraced(function* (
  db: Queryable,
  ctx: LockedMonitorContext,
  input: {
    readonly event: MonitorNotificationEvent
    readonly incidentId: string
    readonly checkinId: string
    readonly checkinStatus: CheckInStatus
    readonly expectedTime: number | null
    readonly durationMs: number | null
    readonly firedAt: number
  },
) {
  if (ctx.monitorMuted || ctx.envMuted || ctx.alertActions.length === 0) return
  const incidentId = yield* decodeIncidentId(input.incidentId).pipe(atDecode)
  const checkinId = yield* decodeCheckInId(input.checkinId).pipe(atDecode)
  yield* enqueueMonitorNotifications(db, ctx.alertActions, {
    version: MONITOR_NOTIFICATION_PAYLOAD_VERSION,
    kind: "cron",
    event: input.event,
    monitor: { id: ctx.monitorId, slug: ctx.slug, name: ctx.name },
    project_id: ctx.projectId,
    environment: ctx.environment,
    incident_id: incidentId,
    checkin_id: checkinId,
    checkin_status: input.checkinStatus,
    ...(input.expectedTime !== null ? { expected_time: input.expectedTime } : {}),
    ...(input.durationMs !== null ? { duration_ms: input.durationMs } : {}),
    fired_at: input.firedAt,
  })
})

export const advanceEnvironmentSchedule = Effect.fnUntraced(function* (
  db: Queryable,
  envId: string,
  config: CronMonitorConfig,
  input: {
    readonly lastCheckin: number | null
    readonly checkinAt: number
    readonly referenceAt: number
    readonly status?: CronEnvStatus
  },
) {
  const shouldAdvance = input.lastCheckin === null || input.lastCheckin <= input.referenceAt
  if (!shouldAdvance && input.status === undefined) return
  const next = shouldAdvance ? computeNextCheckin(input.referenceAt, config) : undefined
  yield* db
    .update(cronMonitorEnvironments)
    .set({
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(next !== undefined
        ? {
            lastCheckin: toDate(input.checkinAt),
            nextCheckin: toDate(next.nextCheckin),
            nextCheckinLatest: toDate(next.nextCheckinLatest),
          }
        : {}),
    })
    .where(eq(cronMonitorEnvironments.id, envId))
    .pipe(atDatabase)
})

export const hasNewerStatusCheckIn = Effect.fnUntraced(function* (
  db: Queryable,
  envId: string,
  dateAddedSec: number,
) {
  const [newer] = yield* db
    .select({ id: cronCheckIns.id })
    .from(cronCheckIns)
    .where(
      and(
        eq(cronCheckIns.monitorEnvironmentId, envId),
        gt(cronCheckIns.dateAdded, toDate(dateAddedSec)),
        ne(cronCheckIns.status, "in_progress"),
      ),
    )
    .limit(1)
    .pipe(atDatabase)
  return newer !== undefined
})

const recentTerminalCheckIns = Effect.fnUntraced(function* (
  db: Queryable,
  envId: string,
  atSec: number,
  limit: number,
) {
  return yield* db
    .select({
      id: cronCheckIns.id,
      status: cronCheckIns.status,
      dateAdded: epochOf(cronCheckIns.dateAdded),
    })
    .from(cronCheckIns)
    .where(
      and(
        eq(cronCheckIns.monitorEnvironmentId, envId),
        lte(cronCheckIns.dateAdded, toDate(atSec)),
        ne(cronCheckIns.status, "in_progress"),
      ),
    )
    .orderBy(desc(cronCheckIns.dateAdded), desc(cronCheckIns.id))
    .limit(limit)
    .pipe(atDatabase)
})

export const applyFailedTransition = Effect.fnUntraced(function* (
  db: Queryable,
  ctx: LockedMonitorContext,
  input: {
    readonly checkinId: string
    readonly checkinStatus: CheckInStatus
    readonly checkinAt: number
    readonly referenceAt: number
    readonly expectedTime: number | null
    readonly durationMs: number | null
    readonly firedAt: number
  },
) {
  if (ctx.envStatus === "error") {
    yield* advanceEnvironmentSchedule(db, ctx.envId, ctx.config, {
      lastCheckin: ctx.lastCheckin,
      checkinAt: input.checkinAt,
      referenceAt: input.referenceAt,
    })
    return false
  }

  const threshold = Math.max(1, ctx.config.failure_issue_threshold)
  let startingCheckinId = input.checkinId
  let startingTimestamp = input.checkinAt

  if (threshold > 1) {
    const recent = yield* recentTerminalCheckIns(db, ctx.envId, input.checkinAt, threshold)

    if (recent.length < threshold || recent.some((item) => item.status === "ok")) {
      yield* advanceEnvironmentSchedule(db, ctx.envId, ctx.config, {
        lastCheckin: ctx.lastCheckin,
        checkinAt: input.checkinAt,
        referenceAt: input.referenceAt,
      })
      return false
    }
    const oldest = recent[recent.length - 1]
    if (oldest !== undefined) {
      startingCheckinId = oldest.id
      startingTimestamp = oldest.dateAdded
    }
  }

  const [lastOk] = yield* db
    .select({ dateAdded: epochOf(cronCheckIns.dateAdded) })
    .from(cronCheckIns)
    .where(
      and(
        eq(cronCheckIns.monitorEnvironmentId, ctx.envId),
        eq(cronCheckIns.status, "ok"),
        lte(cronCheckIns.dateAdded, toDate(startingTimestamp)),
      ),
    )
    .orderBy(desc(cronCheckIns.dateAdded))
    .limit(1)
    .pipe(atDatabase)

  const [inserted] = yield* db
    .insert(cronIncidents)
    .values({
      projectId: ctx.projectId,
      monitorId: ctx.monitorId,
      monitorEnvironmentId: ctx.envId,
      environment: ctx.environment,
      startingCheckinId,
      startingTimestamp: toDate(startingTimestamp),
      lastSuccessfulTimestamp: lastOk !== undefined ? toDate(lastOk.dateAdded) : null,
    })
    .onConflictDoNothing()
    .returning({ id: cronIncidents.id })
    .pipe(atDatabase)

  yield* advanceEnvironmentSchedule(db, ctx.envId, ctx.config, {
    lastCheckin: ctx.lastCheckin,
    checkinAt: input.checkinAt,
    referenceAt: input.referenceAt,
    status: "error",
  })

  if (inserted !== undefined) {
    yield* dispatchMonitorEvent(db, ctx, {
      event: "incident_opened",
      incidentId: inserted.id,
      checkinId: input.checkinId,
      checkinStatus: input.checkinStatus,
      expectedTime: input.expectedTime,
      durationMs: input.durationMs,
      firedAt: input.firedAt,
    })
    return true
  }
  return false
})

export const applyOkTransition = Effect.fnUntraced(function* (
  db: Queryable,
  ctx: LockedMonitorContext,
  input: {
    readonly checkinId: string
    readonly checkinAt: number
    readonly referenceAt: number
    readonly expectedTime: number | null
    readonly durationMs: number | null
    readonly firedAt: number
  },
) {
  const [openIncident] = yield* db
    .select({ id: cronIncidents.id })
    .from(cronIncidents)
    .where(
      and(
        eq(cronIncidents.monitorEnvironmentId, ctx.envId),
        isNull(cronIncidents.resolvingCheckinId),
      ),
    )
    .limit(1)
    .pipe(atDatabase)

  if (openIncident === undefined) {
    yield* advanceEnvironmentSchedule(db, ctx.envId, ctx.config, {
      lastCheckin: ctx.lastCheckin,
      checkinAt: input.checkinAt,
      referenceAt: input.referenceAt,
      status: "ok",
    })
    return
  }

  const threshold = Math.max(1, ctx.config.recovery_threshold)
  let recovered = true
  if (threshold > 1) {
    const recent = yield* recentTerminalCheckIns(db, ctx.envId, input.checkinAt, threshold)
    recovered = recent.length >= threshold && recent.every((item) => item.status === "ok")
  }

  if (!recovered) {
    yield* advanceEnvironmentSchedule(db, ctx.envId, ctx.config, {
      lastCheckin: ctx.lastCheckin,
      checkinAt: input.checkinAt,
      referenceAt: input.referenceAt,
    })
    return
  }

  yield* db
    .update(cronIncidents)
    .set({
      resolvingCheckinId: input.checkinId,
      resolvedAt: toDate(input.firedAt),
    })
    .where(eq(cronIncidents.id, openIncident.id))
    .pipe(atDatabase)

  yield* advanceEnvironmentSchedule(db, ctx.envId, ctx.config, {
    lastCheckin: ctx.lastCheckin,
    checkinAt: input.checkinAt,
    referenceAt: input.referenceAt,
    status: "ok",
  })

  yield* dispatchMonitorEvent(db, ctx, {
    event: "incident_resolved",
    incidentId: openIncident.id,
    checkinId: input.checkinId,
    checkinStatus: "ok",
    expectedTime: input.expectedTime,
    durationMs: input.durationMs,
    firedAt: input.firedAt,
  })
})

export const decodeMonitorContextConfig = Effect.fnUntraced(function* (
  monitorId: unknown,
  projectId: unknown,
  config: unknown,
  alertActions: unknown,
) {
  const parsedMonitorId = yield* decodeMonitorId(monitorId).pipe(atDecode)
  const parsedProjectId = yield* decodeProjectId(projectId).pipe(atDecode)
  const parsedConfig = yield* decodeConfig(config).pipe(atDecode)
  const parsedActions = yield* decodeActions(alertActions).pipe(atDecode)
  return {
    monitorId: parsedMonitorId,
    projectId: parsedProjectId,
    config: parsedConfig,
    alertActions: parsedActions,
  }
})
