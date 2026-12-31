import { encodeAlertActions } from "@watchpost/alerts"
import { InvalidError, NotFoundError } from "@watchpost/failure"
import {
  Database,
  Db,
  atDatabase,
  atDecode,
  decodeMsCursorPage,
  decodeRow,
  decodeRows,
  deleteInBatches,
  epochOf,
  epochOfNullable,
  msCursorBefore,
  msCursorEpoch,
  msOrderDesc,
  whenSome,
  type Queryable,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, desc, eq, isNotNull, lt, sql } from "drizzle-orm"
import { createSelectSchema } from "drizzle-orm/effect-schema"
import { DateTime, Effect, Layer, Option, Schema } from "effect"

import { DEFAULT_MONITOR_ENVIRONMENT } from "../../shared.ts"
import {
  DEFAULT_UPTIME_DOWNTIME_THRESHOLD,
  DEFAULT_UPTIME_INTERVAL_SECONDS,
  DEFAULT_UPTIME_RECOVERY_THRESHOLD,
  DEFAULT_UPTIME_TIMEOUT_MS,
  UptimeCheckSchema,
  UptimeIncidentSchema,
  UptimeMonitorIdSchema,
  UptimeMonitorSchema,
  parseUptimeRequest,
  type UptimeMonitorId,
} from "../model.ts"
import { UptimeMonitorStore } from "../service.ts"
import { uptimeChecks, uptimeIncidents, uptimeMonitors } from "../tables.ts"
import { executeClaimDueUptime, executeRecordUptimeCheck } from "./check.ts"

const decodeMonitor = decodeRow(UptimeMonitorSchema)
const decodeMonitors = decodeRows(UptimeMonitorSchema)
const decodeChecks = decodeRows(UptimeCheckSchema)
const decodeIncidents = decodeRows(UptimeIncidentSchema)
const removedMonitorRow = createSelectSchema(uptimeMonitors, { id: UptimeMonitorIdSchema })

const decodeRemovedMonitor = decodeRow(
  Schema.Struct({ id: removedMonitorRow.fields.id, name: removedMonitorRow.fields.name }),
)

const uptimeMonitorProjection = {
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

const uptimeCheckProjection = {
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

const uptimeIncidentProjection = {
  id: uptimeIncidents.id,
  project_id: uptimeIncidents.projectId,
  monitor_id: uptimeIncidents.monitorId,
  starting_check_id: uptimeIncidents.startingCheckId,
  resolving_check_id: uptimeIncidents.resolvingCheckId,
  starting_timestamp: epochOf(uptimeIncidents.startingTimestamp),
  last_successful_timestamp: epochOfNullable(uptimeIncidents.lastSuccessfulTimestamp),
  resolved_at: epochOfNullable(uptimeIncidents.resolvedAt),
}

const uptimeTarget = (projectId: ProjectId, monitorId: UptimeMonitorId) =>
  and(eq(uptimeMonitors.projectId, projectId), eq(uptimeMonitors.id, monitorId))

const requireUptimeMonitor = Effect.fnUntraced(function* (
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

export const uptimeMonitorStoreLayer = Layer.effect(
  UptimeMonitorStore,
  Effect.gen(function* () {
    const database = yield* Database
    return UptimeMonitorStore.of({
      list: Effect.fn("UptimeMonitorStore.list")(function* (projectId) {
        const rows = yield* (yield* Db)
          .select(uptimeMonitorProjection)
          .from(uptimeMonitors)
          .where(eq(uptimeMonitors.projectId, projectId))
          .orderBy(desc(uptimeMonitors.createdAt), desc(uptimeMonitors.id))
          .pipe(atDatabase)
        return yield* decodeMonitors(rows)
      }),

      get: Effect.fn("UptimeMonitorStore.get")(function* (projectId, monitorId) {
        const [row] = yield* (yield* Db)
          .select(uptimeMonitorProjection)
          .from(uptimeMonitors)
          .where(uptimeTarget(projectId, monitorId))
          .limit(1)
          .pipe(atDatabase)
        if (row === undefined) return yield* new NotFoundError()
        return yield* decodeMonitor(row)
      }),

      create: Effect.fn("UptimeMonitorStore.create")(function* (projectId, input) {
        const method = input.method ?? "GET"
        const validated = yield* parseUptimeRequest({
          method,
          headers: input.headers ?? [],
          body: input.body,
        })
        const actions = yield* encodeAlertActions(input.alert_actions ?? []).pipe(atDecode)
        const status = input.status ?? "active"
        const now = DateTime.toDate(yield* DateTime.now)
        const [row] = yield* (yield* Db)
          .insert(uptimeMonitors)
          .values({
            projectId,
            name: input.name.trim(),
            url: input.url.trim(),
            method,
            headers: validated.headers,
            body: Option.getOrNull(validated.body),
            intervalSeconds: input.interval_seconds ?? DEFAULT_UPTIME_INTERVAL_SECONDS,
            timeoutMs: input.timeout_ms ?? DEFAULT_UPTIME_TIMEOUT_MS,
            expectedStatus: Option.getOrNull(input.expected_status),
            bodyContains: Option.getOrNull(input.body_contains),
            followRedirects: input.follow_redirects ?? true,
            environment: input.environment ?? DEFAULT_MONITOR_ENVIRONMENT,
            status,
            isMuted: input.is_muted ?? false,
            downtimeThreshold: input.downtime_threshold ?? DEFAULT_UPTIME_DOWNTIME_THRESHOLD,
            recoveryThreshold: input.recovery_threshold ?? DEFAULT_UPTIME_RECOVERY_THRESHOLD,
            alertActions: actions,
            nextCheckAt: status === "active" ? now : null,
          })
          .returning(uptimeMonitorProjection)
          .pipe(atDatabase)
        if (row === undefined) return yield* new InvalidError({ detail: "创建 Uptime 监控失败" })
        return yield* decodeMonitor(row)
      }),

      update: Effect.fn("UptimeMonitorStore.update")(function* (projectId, monitorId, input) {
        const db = yield* Db
        const existing = yield* requireUptimeMonitor(db, projectId, monitorId)
        const validated = yield* parseUptimeRequest({
          method: input.method,
          headers: input.headers,
          body: input.body,
        })
        const actions = yield* encodeAlertActions(input.alert_actions).pipe(atDecode)
        const now = DateTime.toDate(yield* DateTime.now)
        const nextCheckAt =
          input.status === "disabled"
            ? null
            : existing.status === "disabled" || existing.nextCheckAt === null
              ? now
              : existing.nextCheckAt
        const [row] = yield* db
          .update(uptimeMonitors)
          .set({
            name: input.name.trim(),
            url: input.url.trim(),
            method: input.method,
            headers: validated.headers,
            body: Option.getOrNull(validated.body),
            intervalSeconds: input.interval_seconds,
            timeoutMs: input.timeout_ms,
            expectedStatus: Option.getOrNull(input.expected_status),
            bodyContains: Option.getOrNull(input.body_contains),
            followRedirects: input.follow_redirects,
            environment: input.environment,
            status: input.status,
            isMuted: input.is_muted,
            downtimeThreshold: input.downtime_threshold,
            recoveryThreshold: input.recovery_threshold,
            alertActions: actions,
            nextCheckAt,
            ...(input.status === "disabled" ? { leaseUntil: null } : {}),
            updatedAt: now,
          })
          .where(uptimeTarget(projectId, monitorId))
          .returning(uptimeMonitorProjection)
          .pipe(atDatabase)
        if (row === undefined) return yield* new NotFoundError()
        return yield* decodeMonitor(row)
      }),

      remove: Effect.fn("UptimeMonitorStore.remove")(function* (projectId, monitorId) {
        const [deleted] = yield* (yield* Db)
          .delete(uptimeMonitors)
          .where(uptimeTarget(projectId, monitorId))
          .returning({ id: uptimeMonitors.id, name: uptimeMonitors.name })
          .pipe(atDatabase)
        if (deleted === undefined) return yield* new NotFoundError()
        return yield* decodeRemovedMonitor(deleted)
      }),

      listChecks: Effect.fn("UptimeMonitorStore.listChecks")(
        function* (projectId, monitorId, options) {
          const db = yield* Db
          yield* requireUptimeMonitor(db, projectId, monitorId)
          const rows = yield* db
            .select({
              ...uptimeCheckProjection,
              cursorAt: msCursorEpoch(uptimeChecks.checkedAt),
            })
            .from(uptimeChecks)
            .where(
              and(
                eq(uptimeChecks.projectId, projectId),
                eq(uptimeChecks.monitorId, monitorId),
                whenSome(options.status, (status) => eq(uptimeChecks.status, status)),
                whenSome(options.cursor, (cursor) =>
                  msCursorBefore(
                    uptimeChecks.checkedAt,
                    uptimeChecks.id,
                    cursor.timestamp,
                    cursor.id,
                  ),
                ),
              ),
            )
            .orderBy(...msOrderDesc(uptimeChecks.checkedAt, uptimeChecks.id))
            .limit(options.limit + 1)
            .pipe(atDatabase)
          return yield* decodeMsCursorPage(rows, options.limit, decodeChecks)
        },
      ),

      listIncidents: Effect.fn("UptimeMonitorStore.listIncidents")(
        function* (projectId, monitorId, options) {
          const db = yield* Db
          yield* requireUptimeMonitor(db, projectId, monitorId)
          const rows = yield* db
            .select({
              ...uptimeIncidentProjection,
              cursorAt: msCursorEpoch(uptimeIncidents.startingTimestamp),
            })
            .from(uptimeIncidents)
            .where(
              and(
                eq(uptimeIncidents.projectId, projectId),
                eq(uptimeIncidents.monitorId, monitorId),
                whenSome(options.cursor, (cursor) =>
                  msCursorBefore(
                    uptimeIncidents.startingTimestamp,
                    uptimeIncidents.id,
                    cursor.timestamp,
                    cursor.id,
                  ),
                ),
              ),
            )
            .orderBy(...msOrderDesc(uptimeIncidents.startingTimestamp, uptimeIncidents.id))
            .limit(options.limit + 1)
            .pipe(atDatabase)
          return yield* decodeMsCursorPage(rows, options.limit, decodeIncidents)
        },
      ),

      claimDue: Effect.fn("UptimeMonitorStore.claimDue")(function* (nowSeconds, limit) {
        return yield* database.transaction(
          Effect.gen(function* () {
            return yield* executeClaimDueUptime(yield* Db, nowSeconds, limit)
          }),
        )
      }),

      recordCheckResult: Effect.fn("UptimeMonitorStore.recordCheckResult")(function* (input) {
        return yield* database.transaction(
          Effect.gen(function* () {
            return yield* executeRecordUptimeCheck(yield* Db, input)
          }),
        )
      }),

      prune: Effect.fn("UptimeMonitorStore.prune")(function* (before, batchSize) {
        const db = yield* Db
        const checks = yield* deleteInBatches(
          db,
          uptimeChecks,
          lt(uptimeChecks.checkedAt, before),
          batchSize,
        )
        const incidents = yield* deleteInBatches(
          db,
          uptimeIncidents,
          sql`${isNotNull(uptimeIncidents.resolvedAt)} and ${lt(uptimeIncidents.resolvedAt, before)}`,
          batchSize,
        )
        return { checks, incidents }
      }),
    })
  }),
)
