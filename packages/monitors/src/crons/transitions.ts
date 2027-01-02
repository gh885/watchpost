import { decodeAlertActions, type AlertAction } from "@watchpost/alerts"
import { CorruptError } from "@watchpost/failure"
import { atDatabase, atDecode, epochOf, toDate, type Queryable } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/wire"
import { and, desc, eq, gt, isNull, lte, ne } from "drizzle-orm"
import type { PgUpdateSetSource } from "drizzle-orm/pg-core"
import { Effect, Option, Result, Schema } from "effect"

import { enqueueMonitorNotifications } from "../notifications/enqueue.ts"
import {
  MONITOR_NOTIFICATION_PAYLOAD_VERSION,
  type MonitorNotificationEvent,
} from "../notifications/model.ts"
import {
  CronCheckInIdSchema,
  CronIncidentIdSchema,
  CronMonitorConfigSchema,
  CronMonitorIdSchema,
  type CheckInStatus,
  type CronEnvStatus,
  type CronMonitorId,
} from "./model.ts"
import {
  computeNextCheckin,
  parseCronMonitorConfig,
  type ParsedCronMonitorConfig,
} from "./schedule.ts"
import { cronCheckIns, cronIncidents, cronMonitorEnvironments } from "./schema.ts"

const decodeConfig = Schema.decodeUnknownEffect(CronMonitorConfigSchema)
const decodeMonitorId = Schema.decodeUnknownEffect(CronMonitorIdSchema)
const decodeProjectId = Schema.decodeUnknownEffect(ProjectIdSchema)
const decodeIncidentId = Schema.decodeUnknownEffect(CronIncidentIdSchema)
const decodeCheckInId = Schema.decodeUnknownEffect(CronCheckInIdSchema)

export type LockedMonitorContext = {
  readonly monitorId: CronMonitorId
  readonly projectId: ProjectId
  readonly slug: string
  readonly name: string
  readonly monitorMuted: boolean
  readonly config: ParsedCronMonitorConfig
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
    expected_time: Option.fromNullOr(input.expectedTime),
    duration_ms: Option.fromNullOr(input.durationMs),
    fired_at: input.firedAt,
  })
})

const advanceEnvironmentSchedule = Effect.fnUntraced(function* (
  db: Queryable,
  envId: string,
  config: ParsedCronMonitorConfig,
  input: {
    readonly lastCheckin: number | null
    readonly checkinAt: number
    readonly referenceAt: number
    readonly status?: CronEnvStatus
  },
) {
  const shouldAdvance = input.lastCheckin === null || input.lastCheckin <= input.checkinAt
  if (!shouldAdvance && input.status === undefined) return
  const patch: PgUpdateSetSource<typeof cronMonitorEnvironments> = { status: input.status }
  if (shouldAdvance) {
    const next = computeNextCheckin(input.referenceAt, config)
    patch.lastCheckin = toDate(input.checkinAt)
    patch.nextCheckin = toDate(next.nextCheckin)
    patch.nextCheckinLatest = toDate(next.nextCheckinLatest)
  }
  yield* db
    .update(cronMonitorEnvironments)
    .set(patch)
    .where(eq(cronMonitorEnvironments.id, envId))
    .pipe(atDatabase)
})

const hasNewerStatusCheckIn = Effect.fnUntraced(function* (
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

export type CheckInTransition = {
  readonly checkinId: string
  readonly checkinStatus: CheckInStatus
  readonly checkinAt: number
  readonly referenceAt: number
  readonly expectedTime: number | null
  readonly durationMs: number | null
  readonly firedAt: number
}

const applyFailedTransition = Effect.fnUntraced(function* (
  db: Queryable,
  ctx: LockedMonitorContext,
  input: CheckInTransition,
) {
  if (ctx.envStatus === "error") {
    yield* advanceEnvironmentSchedule(db, ctx.envId, ctx.config, {
      lastCheckin: ctx.lastCheckin,
      checkinAt: input.checkinAt,
      referenceAt: input.referenceAt,
    })
    return false
  }

  const threshold = Math.max(1, ctx.config.normalized.failure_issue_threshold)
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

const applyOkTransition = Effect.fnUntraced(function* (
  db: Queryable,
  ctx: LockedMonitorContext,
  input: CheckInTransition,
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

  const threshold = Math.max(1, ctx.config.normalized.recovery_threshold)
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

export const applyCheckInTransition = Effect.fnUntraced(function* (
  db: Queryable,
  ctx: LockedMonitorContext,
  input: CheckInTransition,
) {
  if (input.checkinStatus === "in_progress") {
    yield* advanceEnvironmentSchedule(db, ctx.envId, ctx.config, {
      lastCheckin: ctx.lastCheckin,
      checkinAt: input.checkinAt,
      referenceAt: input.referenceAt,
    })
    return
  }
  if (yield* hasNewerStatusCheckIn(db, ctx.envId, input.checkinAt)) return
  if (input.checkinStatus === "ok") {
    yield* applyOkTransition(db, ctx, input)
  } else {
    yield* applyFailedTransition(db, ctx, input)
  }
})

export const decodeMonitorContextConfig = Effect.fnUntraced(function* (
  monitorId: unknown,
  projectId: unknown,
  config: unknown,
  alertActions: unknown,
) {
  const parsedMonitorId = yield* decodeMonitorId(monitorId).pipe(atDecode)
  const parsedProjectId = yield* decodeProjectId(projectId).pipe(atDecode)
  const decodedConfig = yield* decodeConfig(config).pipe(atDecode)
  const parsedConfig = parseCronMonitorConfig(decodedConfig)
  if (Result.isFailure(parsedConfig)) {
    return yield* new CorruptError({ reason: parsedConfig.failure })
  }
  const parsedActions = yield* decodeAlertActions(alertActions).pipe(atDecode)
  return {
    monitorId: parsedMonitorId,
    projectId: parsedProjectId,
    config: parsedConfig.success,
    alertActions: parsedActions,
  }
})
