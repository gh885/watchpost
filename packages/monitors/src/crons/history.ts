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
import type { ProjectId } from "@watchpost/wire"
import { and, eq, isNotNull, lt, sql } from "drizzle-orm"
import { Effect } from "effect"

import type { ListCheckInsOptions, ListIncidentsOptions } from "./cron-monitor-store.ts"
import type { CronMonitorId } from "./model.ts"
import {
  checkInProjection,
  decodeCheckIns,
  decodeIncidents,
  incidentProjection,
  requireMonitorExists,
} from "./projections.ts"
import { cronCheckIns, cronIncidents } from "./schema.ts"

export const listCheckIns = Effect.fn("CronMonitorStore.listCheckIns")(function* (
  projectId: ProjectId,
  monitorId: CronMonitorId,
  options: ListCheckInsOptions,
) {
  const db = yield* Db
  yield* requireMonitorExists(db, projectId, monitorId)
  const rows = yield* db
    .select({
      ...checkInProjection,
      cursorAt: msCursorEpoch(cronCheckIns.dateAdded),
    })
    .from(cronCheckIns)
    .where(
      and(
        eq(cronCheckIns.projectId, projectId),
        eq(cronCheckIns.monitorId, monitorId),
        whenSome(options.environment, (env) => eq(cronCheckIns.environment, env)),
        whenSome(options.status, (status) => eq(cronCheckIns.status, status)),
        whenSome(options.cursor, (cursor) =>
          msCursorBefore(cronCheckIns.dateAdded, cronCheckIns.id, cursor.timestamp, cursor.id),
        ),
      ),
    )
    .orderBy(...msOrderDesc(cronCheckIns.dateAdded, cronCheckIns.id))
    .limit(options.limit + 1)
    .pipe(atDatabase)
  return yield* decodeMsCursorPage(rows, options.limit, decodeCheckIns)
})

export const listIncidents = Effect.fn("CronMonitorStore.listIncidents")(function* (
  projectId: ProjectId,
  monitorId: CronMonitorId,
  options: ListIncidentsOptions,
) {
  const db = yield* Db
  yield* requireMonitorExists(db, projectId, monitorId)
  const rows = yield* db
    .select({
      ...incidentProjection,
      cursorAt: msCursorEpoch(cronIncidents.startingTimestamp),
    })
    .from(cronIncidents)
    .where(
      and(
        eq(cronIncidents.projectId, projectId),
        eq(cronIncidents.monitorId, monitorId),
        whenSome(options.environment, (env) => eq(cronIncidents.environment, env)),
        whenSome(options.cursor, (cursor) =>
          msCursorBefore(
            cronIncidents.startingTimestamp,
            cronIncidents.id,
            cursor.timestamp,
            cursor.id,
          ),
        ),
      ),
    )
    .orderBy(...msOrderDesc(cronIncidents.startingTimestamp, cronIncidents.id))
    .limit(options.limit + 1)
    .pipe(atDatabase)
  return yield* decodeMsCursorPage(rows, options.limit, decodeIncidents)
})

export const pruneHistory = Effect.fn("CronMonitorStore.prune")(function* (
  before: Date,
  batchSize: number,
) {
  const db = yield* Db
  const checkIns = yield* deleteInBatches(
    db,
    cronCheckIns,
    sql`${cronCheckIns.status} <> 'in_progress' and ${lt(cronCheckIns.dateAdded, before)}`,
    batchSize,
  )
  const incidents = yield* deleteInBatches(
    db,
    cronIncidents,
    sql`${isNotNull(cronIncidents.resolvedAt)} and ${lt(cronIncidents.resolvedAt, before)}`,
    batchSize,
  )
  return { checkIns, incidents }
})
