import { encodeAlertActions } from "@watchpost/alerts"
import { InvalidError, NotFoundError } from "@watchpost/failure"
import { Db, TxDb, atDatabase, atDecode } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { desc, eq, sql } from "drizzle-orm"
import { DateTime, Effect, Option } from "effect"

import { DEFAULT_MONITOR_ENVIRONMENT } from "../model.ts"
import { cancelMonitorNotifications } from "../stop.ts"
import {
  DEFAULT_UPTIME_DOWNTIME_THRESHOLD,
  DEFAULT_UPTIME_INTERVAL_SECONDS,
  DEFAULT_UPTIME_RECOVERY_THRESHOLD,
  DEFAULT_UPTIME_TIMEOUT_MS,
  parseUptimeRequest,
  type CreateUptimeMonitorInput,
  type UpdateUptimeMonitorInput,
  type UptimeMonitorId,
} from "./model.ts"
import {
  decodeMonitor,
  decodeMonitors,
  decodeRemovedMonitor,
  uptimeMonitorProjection,
  uptimeTarget,
} from "./projections.ts"
import { uptimeMonitors } from "./schema.ts"

export const listMonitors = Effect.fn("UptimeMonitorStore.list")(function* (projectId: ProjectId) {
  const db = yield* Db
  const rows = yield* db
    .select(uptimeMonitorProjection)
    .from(uptimeMonitors)
    .where(eq(uptimeMonitors.projectId, projectId))
    .orderBy(desc(uptimeMonitors.createdAt), desc(uptimeMonitors.id))
    .pipe(atDatabase)
  return yield* decodeMonitors(rows)
})

export const getMonitor = Effect.fn("UptimeMonitorStore.get")(function* (
  projectId: ProjectId,
  monitorId: UptimeMonitorId,
) {
  const db = yield* Db
  const [row] = yield* db
    .select(uptimeMonitorProjection)
    .from(uptimeMonitors)
    .where(uptimeTarget(projectId, monitorId))
    .limit(1)
    .pipe(atDatabase)
  if (row === undefined) return yield* new NotFoundError()
  return yield* decodeMonitor(row)
})

export const createMonitor = Effect.fn("UptimeMonitorStore.create")(function* (
  projectId: ProjectId,
  input: CreateUptimeMonitorInput,
) {
  const method = input.method ?? "GET"
  const validated = yield* parseUptimeRequest({
    method,
    headers: input.headers ?? [],
    body: input.body,
  })
  const actions = yield* encodeAlertActions(input.alert_actions ?? []).pipe(atDecode)
  const status = input.status ?? "active"
  const now = yield* DateTime.nowAsDate
  const db = yield* Db
  const [row] = yield* db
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
})

export const updateMonitor = Effect.fn("UptimeMonitorStore.update")(function* (
  projectId: ProjectId,
  monitorId: UptimeMonitorId,
  input: UpdateUptimeMonitorInput,
) {
  const db = yield* Db
  const validated = yield* parseUptimeRequest({
    method: input.method,
    headers: input.headers,
    body: input.body,
  })
  const actions = yield* encodeAlertActions(input.alert_actions).pipe(atDecode)
  const now = yield* DateTime.nowAsDate
  const disabled = input.status === "disabled"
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
      nextCheckAt: disabled
        ? null
        : sql`coalesce(${uptimeMonitors.nextCheckAt}, clock_timestamp())`,
      leaseToken: null,
      leaseUntil: null,
      updatedAt: now,
    })
    .where(uptimeTarget(projectId, monitorId))
    .returning(uptimeMonitorProjection)
    .pipe(atDatabase)
  if (row === undefined) return yield* new NotFoundError()
  return yield* decodeMonitor(row)
})

export const removeMonitor = Effect.fn("UptimeMonitorStore.remove")(function* (
  projectId: ProjectId,
  monitorId: UptimeMonitorId,
) {
  const db = yield* TxDb
  const [deleted] = yield* db
    .delete(uptimeMonitors)
    .where(uptimeTarget(projectId, monitorId))
    .returning({ id: uptimeMonitors.id, name: uptimeMonitors.name })
    .pipe(atDatabase)
  if (deleted === undefined) return yield* new NotFoundError()
  yield* cancelMonitorNotifications(projectId, { kind: "uptime", id: monitorId })
  return yield* decodeRemovedMonitor(deleted)
})
