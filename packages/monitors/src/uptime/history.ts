import {
  Db,
  atDatabase,
  decodeMsCursorPage,
  deleteInBatches,
  msCursorBefore,
  msCursorEpoch,
  msOrderDesc,
  whenSome,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, eq, isNotNull, lt, sql } from "drizzle-orm"
import { Effect } from "effect"

import type { UptimeMonitorId } from "./model.ts"
import {
  decodeChecks,
  decodeIncidents,
  requireUptimeMonitor,
  uptimeCheckProjection,
  uptimeIncidentProjection,
} from "./projections.ts"
import { uptimeChecks, uptimeIncidents } from "./schema.ts"
import type { ListUptimeChecksOptions, ListUptimeIncidentsOptions } from "./uptime-monitor-store.ts"

export const listChecks = Effect.fn("UptimeMonitorStore.listChecks")(function* (
  projectId: ProjectId,
  monitorId: UptimeMonitorId,
  options: ListUptimeChecksOptions,
) {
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
          msCursorBefore(uptimeChecks.checkedAt, uptimeChecks.id, cursor.timestamp, cursor.id),
        ),
      ),
    )
    .orderBy(...msOrderDesc(uptimeChecks.checkedAt, uptimeChecks.id))
    .limit(options.limit + 1)
    .pipe(atDatabase)
  return yield* decodeMsCursorPage(rows, options.limit, decodeChecks)
})

export const listIncidents = Effect.fn("UptimeMonitorStore.listIncidents")(function* (
  projectId: ProjectId,
  monitorId: UptimeMonitorId,
  options: ListUptimeIncidentsOptions,
) {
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
})

export const pruneHistory = Effect.fn("UptimeMonitorStore.prune")(function* (
  before: Date,
  batchSize: number,
) {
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
})
