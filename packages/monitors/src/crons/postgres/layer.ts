import { encodeAlertActions } from "@watchpost/alerts"
import { slugifyMonitorSlug } from "@watchpost/events/interfaces"
import { InvalidError, NotFoundError } from "@watchpost/failure"
import {
  Database,
  Db,
  TxDb,
  atDatabase,
  atDecode,
  decodeMsCursorPage,
  decodeRow,
  deleteInBatches,
  msCursorBefore,
  msCursorEpoch,
  msOrderDesc,
  whenSome,
  type Queryable,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, desc, eq, isNotNull, lt, ne, sql } from "drizzle-orm"
import { createSelectSchema } from "drizzle-orm/effect-schema"
import { DateTime, Effect, Layer, Result, Schema } from "effect"
import { SecureRandom } from "effect/crypto"

import { CronMonitorIdSchema, type CronMonitorId } from "../model.ts"
import { parseCronMonitorConfig } from "../schedule.ts"
import { CronMonitorStore } from "../service.ts"
import { cronCheckIns, cronIncidents, cronMonitorEnvironments, cronMonitors } from "../tables.ts"
import { executeSweepMissed, executeSweepTimeouts } from "./clock.ts"
import { executeRecordCheckIn } from "./ingest.ts"
import {
  checkInProjection,
  decodeCheckIns,
  decodeEnv,
  decodeIncidents,
  envProjection,
  hydrateMonitors,
  incidentProjection,
  monitorProjection,
} from "./queries.ts"

const removedMonitorRow = createSelectSchema(cronMonitors, { id: CronMonitorIdSchema })

const decodeRemovedMonitor = decodeRow(
  Schema.Struct({ id: removedMonitorRow.fields.id, name: removedMonitorRow.fields.name }),
)

const monitorTarget = (projectId: ProjectId, monitorId: CronMonitorId) =>
  and(eq(cronMonitors.projectId, projectId), eq(cronMonitors.id, monitorId))

const hydrateOneMonitor = Effect.fnUntraced(function* (
  db: Queryable,
  row: Parameters<typeof hydrateMonitors>[1][number] | undefined,
) {
  if (row === undefined) return yield* new NotFoundError()
  const [hydrated] = yield* hydrateMonitors(db, [row])
  if (hydrated === undefined) return yield* new NotFoundError()
  return hydrated
})

const requireMonitorExists = Effect.fnUntraced(function* (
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

const ensureSlugAvailable = Effect.fnUntraced(function* (
  db: Queryable,
  projectId: ProjectId,
  slug: string,
  excludeId?: CronMonitorId,
) {
  const [conflict] = yield* db
    .select({ id: cronMonitors.id })
    .from(cronMonitors)
    .where(
      and(
        eq(cronMonitors.projectId, projectId),
        eq(cronMonitors.slug, slug),
        excludeId !== undefined ? ne(cronMonitors.id, excludeId) : undefined,
      ),
    )
    .limit(1)
    .pipe(atDatabase)
  if (conflict !== undefined) {
    return yield* new InvalidError({ detail: `同一项目下已存在 Slug 为「${slug}」的 Cron 监控` })
  }
  return undefined
})

export const cronMonitorStoreLayer = Layer.effect(
  CronMonitorStore,
  Effect.gen(function* () {
    const database = yield* Database
    const random = yield* SecureRandom.SecureRandom
    return CronMonitorStore.of({
      list: Effect.fn("CronMonitorStore.list")(function* (projectId) {
        const db = yield* Db
        const rows = yield* db
          .select(monitorProjection)
          .from(cronMonitors)
          .where(eq(cronMonitors.projectId, projectId))
          .orderBy(desc(cronMonitors.createdAt), desc(cronMonitors.id))
          .pipe(atDatabase)
        return yield* hydrateMonitors(db, rows)
      }),

      get: Effect.fn("CronMonitorStore.get")(function* (projectId, monitorId) {
        const db = yield* Db
        const [row] = yield* db
          .select(monitorProjection)
          .from(cronMonitors)
          .where(monitorTarget(projectId, monitorId))
          .limit(1)
          .pipe(atDatabase)
        return yield* hydrateOneMonitor(db, row)
      }),

      create: Effect.fn("CronMonitorStore.create")(function* (projectId, input) {
        const db = yield* Db
        const parsedConfig = parseCronMonitorConfig(input.config)
        if (Result.isFailure(parsedConfig)) {
          return yield* new InvalidError({ detail: parsedConfig.failure })
        }
        const config = parsedConfig.success.normalized
        const slug = input.slug ?? slugifyMonitorSlug(input.name)
        if (slug.length === 0) {
          return yield* new InvalidError({ detail: "无法从名称生成有效 Slug，请手动指定" })
        }
        yield* ensureSlugAvailable(db, projectId, slug)
        const actions = yield* encodeAlertActions(input.alert_actions ?? []).pipe(atDecode)
        const [row] = yield* db
          .insert(cronMonitors)
          .values({
            projectId,
            slug,
            name: input.name.trim(),
            status: input.status ?? "active",
            isUpserting: false,
            isMuted: input.is_muted ?? false,
            config,
            alertActions: actions,
          })
          .returning(monitorProjection)
          .pipe(atDatabase)
        if (row === undefined) return yield* new InvalidError({ detail: "创建 Cron 监控失败" })
        const [hydrated] = yield* hydrateMonitors(db, [row])
        if (hydrated === undefined) return yield* new InvalidError({ detail: "创建 Cron 监控失败" })
        return hydrated
      }),

      update: Effect.fn("CronMonitorStore.update")(function* (projectId, monitorId, input) {
        const db = yield* Db
        yield* requireMonitorExists(db, projectId, monitorId)
        const parsedConfig = parseCronMonitorConfig(input.config)
        if (Result.isFailure(parsedConfig)) {
          return yield* new InvalidError({ detail: parsedConfig.failure })
        }
        const config = parsedConfig.success.normalized
        yield* ensureSlugAvailable(db, projectId, input.slug, monitorId)
        const actions = yield* encodeAlertActions(input.alert_actions).pipe(atDecode)
        const now = DateTime.toDate(yield* DateTime.now)
        const [row] = yield* db
          .update(cronMonitors)
          .set({
            name: input.name.trim(),
            slug: input.slug,
            status: input.status,
            isMuted: input.is_muted,
            config,
            alertActions: actions,
            updatedAt: now,
          })
          .where(monitorTarget(projectId, monitorId))
          .returning(monitorProjection)
          .pipe(atDatabase)
        return yield* hydrateOneMonitor(db, row)
      }),

      remove: Effect.fn("CronMonitorStore.remove")(function* (projectId, monitorId) {
        const [deleted] = yield* (yield* Db)
          .delete(cronMonitors)
          .where(monitorTarget(projectId, monitorId))
          .returning({ id: cronMonitors.id, name: cronMonitors.name })
          .pipe(atDatabase)
        if (deleted === undefined) return yield* new NotFoundError()
        return yield* decodeRemovedMonitor(deleted)
      }),

      setEnvironmentMuted: Effect.fn("CronMonitorStore.setEnvironmentMuted")(
        function* (projectId, monitorId, environment, isMuted) {
          const db = yield* Db
          yield* requireMonitorExists(db, projectId, monitorId)
          const [row] = yield* db
            .update(cronMonitorEnvironments)
            .set({ isMuted })
            .where(
              and(
                eq(cronMonitorEnvironments.projectId, projectId),
                eq(cronMonitorEnvironments.monitorId, monitorId),
                eq(cronMonitorEnvironments.environment, environment),
              ),
            )
            .returning(envProjection)
            .pipe(atDatabase)
          if (row === undefined) return yield* new NotFoundError()
          return yield* decodeEnv(row)
        },
      ),

      listCheckIns: Effect.fn("CronMonitorStore.listCheckIns")(
        function* (projectId, monitorId, options) {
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
                  msCursorBefore(
                    cronCheckIns.dateAdded,
                    cronCheckIns.id,
                    cursor.timestamp,
                    cursor.id,
                  ),
                ),
              ),
            )
            .orderBy(...msOrderDesc(cronCheckIns.dateAdded, cronCheckIns.id))
            .limit(options.limit + 1)
            .pipe(atDatabase)
          return yield* decodeMsCursorPage(rows, options.limit, decodeCheckIns)
        },
      ),

      listIncidents: Effect.fn("CronMonitorStore.listIncidents")(
        function* (projectId, monitorId, options) {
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
        },
      ),

      recordCheckIn: Effect.fn("CronMonitorStore.recordCheckIn")(function* (input) {
        return yield* executeRecordCheckIn(yield* TxDb, random, input)
      }),

      sweepMissed: Effect.fn("CronMonitorStore.sweepMissed")(function* (nowSeconds, limit) {
        return yield* database.transaction(
          Effect.gen(function* () {
            return yield* executeSweepMissed(yield* Db, random, nowSeconds, limit)
          }),
        )
      }),

      sweepTimeouts: Effect.fn("CronMonitorStore.sweepTimeouts")(function* (nowSeconds, limit) {
        return yield* database.transaction(
          Effect.gen(function* () {
            return yield* executeSweepTimeouts(yield* Db, nowSeconds, limit)
          }),
        )
      }),

      prune: Effect.fn("CronMonitorStore.prune")(function* (before, batchSize) {
        const db = yield* Db
        const checkIns = yield* deleteInBatches(
          db,
          cronCheckIns,
          lt(cronCheckIns.dateAdded, before),
          batchSize,
        )
        const incidents = yield* deleteInBatches(
          db,
          cronIncidents,
          sql`${isNotNull(cronIncidents.resolvedAt)} and ${lt(cronIncidents.resolvedAt, before)}`,
          batchSize,
        )
        return { checkIns, incidents }
      }),
    })
  }),
)
