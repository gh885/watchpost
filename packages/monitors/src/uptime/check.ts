import { decodeAlertActions, type AlertAction } from "@watchpost/alerts"
import { atDatabase, atDecode, epochOf, toDate, type Queryable } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/wire"
import { and, asc, desc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"

import { enqueueMonitorNotifications } from "../notifications/enqueue.ts"
import {
  MONITOR_NOTIFICATION_PAYLOAD_VERSION,
  type MonitorNotificationEvent,
} from "../notifications/model.ts"
import {
  UptimeCheckIdSchema,
  UptimeHeaderSchema,
  UptimeHttpMethodSchema,
  UptimeIncidentIdSchema,
  UptimeMonitorIdSchema,
  type UptimeHealthStatus,
  type UptimeHttpMethod,
  type UptimeMonitorId,
} from "./model.ts"
import { uptimeChecks, uptimeIncidents, uptimeMonitors } from "./schema.ts"
import type {
  DueUptimeMonitor,
  RecordUptimeCheckInput,
  UptimeClaim,
} from "./uptime-monitor-store.ts"

const LEASE_BUFFER_SECONDS = 30

const decodeMonitorId = Schema.decodeUnknownEffect(UptimeMonitorIdSchema)
const decodeProjectId = Schema.decodeUnknownEffect(ProjectIdSchema)
const decodeCheckId = Schema.decodeUnknownEffect(UptimeCheckIdSchema)
const decodeIncidentId = Schema.decodeUnknownEffect(UptimeIncidentIdSchema)
const decodeMethod = Schema.decodeUnknownEffect(UptimeHttpMethodSchema)
const decodeHeaders = Schema.decodeUnknownEffect(Schema.Array(UptimeHeaderSchema))

type LockedUptimeMonitor = {
  readonly id: UptimeMonitorId
  readonly projectId: ProjectId
  readonly name: string
  readonly url: string
  readonly method: UptimeHttpMethod
  readonly environment: string
  readonly intervalSeconds: number
  readonly isMuted: boolean
  readonly uptimeStatus: UptimeHealthStatus
  readonly downtimeThreshold: number
  readonly recoveryThreshold: number
  readonly consecutiveFailures: number
  readonly consecutiveSuccesses: number
  readonly alertActions: readonly AlertAction[]
}

const dispatchUptimeNotification = Effect.fnUntraced(function* (
  db: Queryable,
  monitor: LockedUptimeMonitor,
  input: RecordUptimeCheckInput,
  event: MonitorNotificationEvent,
  incidentIdRaw: string,
  checkIdRaw: string,
) {
  if (monitor.isMuted || monitor.alertActions.length === 0) return
  const incidentId = yield* decodeIncidentId(incidentIdRaw).pipe(atDecode)
  const checkId = yield* decodeCheckId(checkIdRaw).pipe(atDecode)
  yield* enqueueMonitorNotifications(db, monitor.alertActions, {
    version: MONITOR_NOTIFICATION_PAYLOAD_VERSION,
    kind: "uptime",
    event,
    monitor: {
      id: monitor.id,
      name: monitor.name,
      url: monitor.url,
      method: monitor.method,
    },
    project_id: monitor.projectId,
    environment: monitor.environment,
    incident_id: incidentId,
    check_id: checkId,
    check_status: input.status,
    reason: input.reason,
    http_status_code: input.httpStatusCode,
    duration_ms: input.durationMs,
    error_message: input.errorMessage,
    fired_at: input.checkedAt,
  })
})

const applyUptimeFailure = Effect.fnUntraced(function* (
  db: Queryable,
  monitor: LockedUptimeMonitor,
  input: RecordUptimeCheckInput,
  checkId: string,
) {
  const nextFailures = monitor.consecutiveFailures + 1
  if (nextFailures < monitor.downtimeThreshold) {
    return {
      uptimeStatus: monitor.uptimeStatus,
      consecutiveFailures: nextFailures,
      consecutiveSuccesses: 0,
    } as const
  }

  const [lastOk] = yield* db
    .select({ checkedAt: epochOf(uptimeChecks.checkedAt) })
    .from(uptimeChecks)
    .where(
      and(
        eq(uptimeChecks.monitorId, monitor.id),
        eq(uptimeChecks.status, "success"),
        lte(uptimeChecks.checkedAt, toDate(input.checkedAt)),
      ),
    )
    .orderBy(desc(uptimeChecks.checkedAt))
    .limit(1)
    .pipe(atDatabase)

  const [inserted] = yield* db
    .insert(uptimeIncidents)
    .values({
      projectId: monitor.projectId,
      monitorId: monitor.id,
      startingCheckId: checkId,
      startingTimestamp: toDate(input.checkedAt),
      lastSuccessfulTimestamp: lastOk !== undefined ? toDate(lastOk.checkedAt) : null,
    })
    .onConflictDoNothing()
    .returning({ id: uptimeIncidents.id })
    .pipe(atDatabase)

  if (inserted !== undefined) {
    yield* dispatchUptimeNotification(db, monitor, input, "incident_opened", inserted.id, checkId)
  }

  return {
    uptimeStatus: "failed" as const,
    consecutiveFailures: nextFailures,
    consecutiveSuccesses: 0,
  }
})

const applyUptimeSuccess = Effect.fnUntraced(function* (
  db: Queryable,
  monitor: LockedUptimeMonitor,
  input: RecordUptimeCheckInput,
  checkId: string,
) {
  const nextSuccesses = monitor.consecutiveSuccesses + 1
  const [openIncident] = yield* db
    .select({ id: uptimeIncidents.id })
    .from(uptimeIncidents)
    .where(and(eq(uptimeIncidents.monitorId, monitor.id), isNull(uptimeIncidents.resolvingCheckId)))
    .limit(1)
    .pipe(atDatabase)

  if (openIncident === undefined) {
    return {
      uptimeStatus: "ok" as const,
      consecutiveFailures: 0,
      consecutiveSuccesses: nextSuccesses,
    }
  }

  if (nextSuccesses < monitor.recoveryThreshold) {
    return {
      uptimeStatus: "failed" as const,
      consecutiveFailures: 0,
      consecutiveSuccesses: nextSuccesses,
    }
  }

  yield* db
    .update(uptimeIncidents)
    .set({
      resolvingCheckId: checkId,
      resolvedAt: toDate(input.checkedAt),
    })
    .where(eq(uptimeIncidents.id, openIncident.id))
    .pipe(atDatabase)

  yield* dispatchUptimeNotification(
    db,
    monitor,
    input,
    "incident_resolved",
    openIncident.id,
    checkId,
  )

  return {
    uptimeStatus: "ok" as const,
    consecutiveFailures: 0,
    consecutiveSuccesses: nextSuccesses,
  }
})

const decodeToken = Schema.decodeUnknownEffect(Schema.String.check(Schema.isUUID()))

export const executeClaimUptime = Effect.fnUntraced(function* (
  db: Queryable,
  request: UptimeClaim,
) {
  const candidates = db.$with("candidates").as(
    db
      .select({ id: uptimeMonitors.id })
      .from(uptimeMonitors)
      .where(
        and(
          eq(uptimeMonitors.status, "active"),
          request.kind === "due"
            ? lte(uptimeMonitors.nextCheckAt, sql`now()`)
            : eq(uptimeMonitors.id, request.monitorId),
          or(isNull(uptimeMonitors.leaseUntil), lte(uptimeMonitors.leaseUntil, sql`now()`)),
        ),
      )
      .orderBy(asc(uptimeMonitors.nextCheckAt), asc(uptimeMonitors.id))
      .limit(request.kind === "due" ? request.limit : 1)
      .for("update", { skipLocked: true }),
  )
  const rows = yield* db
    .with(candidates)
    .update(uptimeMonitors)
    .set({
      leaseToken: sql`gen_random_uuid()`,
      leaseUntil: sql`clock_timestamp() + ${uptimeMonitors.timeoutMs} * interval '1 millisecond' + ${LEASE_BUFFER_SECONDS} * interval '1 second'`,
    })
    .where(inArray(uptimeMonitors.id, db.select({ id: candidates.id }).from(candidates)))
    .returning({
      id: uptimeMonitors.id,
      token: uptimeMonitors.leaseToken,
      projectId: uptimeMonitors.projectId,
      url: uptimeMonitors.url,
      method: uptimeMonitors.method,
      headers: uptimeMonitors.headers,
      body: uptimeMonitors.body,
      timeoutMs: uptimeMonitors.timeoutMs,
      expectedStatus: uptimeMonitors.expectedStatus,
      bodyContains: uptimeMonitors.bodyContains,
      followRedirects: uptimeMonitors.followRedirects,
    })
    .pipe(atDatabase)

  const claimed: DueUptimeMonitor[] = []
  for (const row of rows) {
    claimed.push({
      id: yield* decodeMonitorId(row.id).pipe(atDecode),
      token: yield* decodeToken(row.token).pipe(atDecode),
      projectId: yield* decodeProjectId(row.projectId).pipe(atDecode),
      url: row.url,
      method: yield* decodeMethod(row.method).pipe(atDecode),
      headers: yield* decodeHeaders(row.headers).pipe(atDecode),
      body: Option.fromNullOr(row.body),
      timeoutMs: row.timeoutMs,
      expectedStatus: Option.fromNullOr(row.expectedStatus),
      bodyContains: Option.fromNullOr(row.bodyContains),
      followRedirects: row.followRedirects,
    })
  }
  return claimed
})

export const executeRecordUptimeCheck = Effect.fnUntraced(function* (
  db: Queryable,
  input: RecordUptimeCheckInput,
) {
  const [row] = yield* db
    .select({
      id: uptimeMonitors.id,
      projectId: uptimeMonitors.projectId,
      name: uptimeMonitors.name,
      url: uptimeMonitors.url,
      method: uptimeMonitors.method,
      environment: uptimeMonitors.environment,
      intervalSeconds: uptimeMonitors.intervalSeconds,
      uptimeStatus: uptimeMonitors.uptimeStatus,
      isMuted: uptimeMonitors.isMuted,
      downtimeThreshold: uptimeMonitors.downtimeThreshold,
      recoveryThreshold: uptimeMonitors.recoveryThreshold,
      consecutiveFailures: uptimeMonitors.consecutiveFailures,
      consecutiveSuccesses: uptimeMonitors.consecutiveSuccesses,
      alertActions: uptimeMonitors.alertActions,
    })
    .from(uptimeMonitors)
    .where(
      and(
        eq(uptimeMonitors.id, input.monitorId),
        eq(uptimeMonitors.status, "active"),
        eq(uptimeMonitors.leaseToken, input.token),
        gt(uptimeMonitors.leaseUntil, sql`clock_timestamp()`),
      ),
    )
    .for("update")
    .pipe(atDatabase)

  if (row === undefined) return false

  const monitor: LockedUptimeMonitor = {
    id: yield* decodeMonitorId(row.id).pipe(atDecode),
    projectId: yield* decodeProjectId(row.projectId).pipe(atDecode),
    name: row.name,
    url: row.url,
    method: yield* decodeMethod(row.method).pipe(atDecode),
    environment: row.environment,
    intervalSeconds: row.intervalSeconds,
    isMuted: row.isMuted,
    uptimeStatus: row.uptimeStatus,
    downtimeThreshold: row.downtimeThreshold,
    recoveryThreshold: row.recoveryThreshold,
    consecutiveFailures: row.consecutiveFailures,
    consecutiveSuccesses: row.consecutiveSuccesses,
    alertActions: yield* decodeAlertActions(row.alertActions).pipe(atDecode),
  }

  const [check] = yield* db
    .insert(uptimeChecks)
    .values({
      projectId: monitor.projectId,
      monitorId: monitor.id,
      status: input.status,
      reason: Option.getOrNull(input.reason),
      httpStatusCode: Option.getOrNull(input.httpStatusCode),
      durationMs: Math.max(0, Math.round(input.durationMs)),
      errorMessage: Option.getOrNull(input.errorMessage),
      checkedAt: toDate(input.checkedAt),
    })
    .returning({ id: uptimeChecks.id })
    .pipe(atDatabase)

  if (check === undefined) return false

  const nextState =
    input.status === "failure"
      ? yield* applyUptimeFailure(db, monitor, input, check.id)
      : yield* applyUptimeSuccess(db, monitor, input, check.id)

  yield* db
    .update(uptimeMonitors)
    .set({
      uptimeStatus: nextState.uptimeStatus,
      consecutiveFailures: nextState.consecutiveFailures,
      consecutiveSuccesses: nextState.consecutiveSuccesses,
      lastCheckAt: toDate(input.checkedAt),
      nextCheckAt: toDate(input.checkedAt + monitor.intervalSeconds),
      leaseToken: null,
      leaseUntil: null,
      lastStatusCode: Option.getOrNull(input.httpStatusCode),
      lastDurationMs: Math.max(0, Math.round(input.durationMs)),
    })
    .where(eq(uptimeMonitors.id, monitor.id))
    .pipe(atDatabase)

  return true
})
