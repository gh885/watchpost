import { encodeAlertActions } from "@watchpost/alerts"
import { slugifyMonitorSlug } from "@watchpost/events"
import { InvalidError, NotFoundError } from "@watchpost/failure"
import { Db, TxDb, atDatabase, atDecode, decodeRow, type Queryable } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { and, desc, eq, ne } from "drizzle-orm"
import { createSelectSchema } from "drizzle-orm/effect-schema"
import { DateTime, Effect, Result, Schema } from "effect"

import { cancelMonitorNotifications } from "../stop.ts"
import { refreshDeadlines } from "./deadlines.ts"
import {
  CronMonitorIdSchema,
  type CreateCronMonitorInput,
  type CronMonitorId,
  type UpdateCronMonitorInput,
} from "./model.ts"
import {
  decodeEnv,
  envProjection,
  hydrateMonitors,
  hydrateOneMonitor,
  monitorProjection,
  monitorTarget,
  requireMonitorExists,
} from "./projections.ts"
import { parseCronMonitorConfig } from "./schedule.ts"
import { cronMonitorEnvironments, cronMonitors } from "./schema.ts"

const removedMonitorRow = createSelectSchema(cronMonitors, { id: CronMonitorIdSchema })

const decodeRemovedMonitor = decodeRow(
  Schema.Struct({ id: removedMonitorRow.fields.id, name: removedMonitorRow.fields.name }),
)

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

export const listMonitors = Effect.fn("CronMonitorStore.list")(function* (projectId: ProjectId) {
  const db = yield* Db
  const rows = yield* db
    .select(monitorProjection)
    .from(cronMonitors)
    .where(eq(cronMonitors.projectId, projectId))
    .orderBy(desc(cronMonitors.createdAt), desc(cronMonitors.id))
    .pipe(atDatabase)
  return yield* hydrateMonitors(db, rows)
})

export const getMonitor = Effect.fn("CronMonitorStore.get")(function* (
  projectId: ProjectId,
  monitorId: CronMonitorId,
) {
  const db = yield* Db
  const [row] = yield* db
    .select(monitorProjection)
    .from(cronMonitors)
    .where(monitorTarget(projectId, monitorId))
    .limit(1)
    .pipe(atDatabase)
  return yield* hydrateOneMonitor(db, row)
})

export const createMonitor = Effect.fn("CronMonitorStore.create")(function* (
  projectId: ProjectId,
  input: CreateCronMonitorInput,
) {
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
})

export const updateMonitor = Effect.fn("CronMonitorStore.update")(function* (
  projectId: ProjectId,
  monitorId: CronMonitorId,
  input: UpdateCronMonitorInput,
) {
  const db = yield* TxDb
  const [monitor] = yield* db
    .select({ id: cronMonitors.id, config: cronMonitors.config, status: cronMonitors.status })
    .from(cronMonitors)
    .where(monitorTarget(projectId, monitorId))
    .for("update")
    .pipe(atDatabase)
  if (monitor === undefined) return yield* new NotFoundError()
  const parsedConfig = parseCronMonitorConfig(input.config)
  if (Result.isFailure(parsedConfig)) {
    return yield* new InvalidError({ detail: parsedConfig.failure })
  }
  const config = parsedConfig.success.normalized
  yield* ensureSlugAvailable(db, projectId, input.slug, monitorId)
  const actions = yield* encodeAlertActions(input.alert_actions).pipe(atDecode)
  const now = yield* DateTime.nowAsDate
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
  yield* refreshDeadlines(
    monitor,
    parsedConfig.success,
    now,
    monitor.status === "disabled" && input.status === "active",
  )
  return yield* hydrateOneMonitor(db, row)
})

export const removeMonitor = Effect.fn("CronMonitorStore.remove")(function* (
  projectId: ProjectId,
  monitorId: CronMonitorId,
) {
  const db = yield* TxDb
  const [deleted] = yield* db
    .delete(cronMonitors)
    .where(monitorTarget(projectId, monitorId))
    .returning({ id: cronMonitors.id, name: cronMonitors.name })
    .pipe(atDatabase)
  if (deleted === undefined) return yield* new NotFoundError()
  yield* cancelMonitorNotifications(projectId, { kind: "cron", id: monitorId })
  return yield* decodeRemovedMonitor(deleted)
})

export const setEnvironmentMuted = Effect.fn("CronMonitorStore.setEnvironmentMuted")(function* (
  projectId: ProjectId,
  monitorId: CronMonitorId,
  environment: string,
  isMuted: boolean,
) {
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
})
