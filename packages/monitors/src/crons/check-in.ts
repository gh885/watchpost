import { CorruptError } from "@watchpost/failure"
import {
  TxDb,
  atDatabase,
  epochOf,
  epochOfNullable,
  toDate,
  type Queryable,
} from "@watchpost/postgres"
import { and, desc, eq, lte, sql } from "drizzle-orm"
import { Effect, Option, Result } from "effect"
import { type SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import { DEFAULT_MONITOR_ENVIRONMENT, type MonitorStoreError } from "../model.ts"
import type { RecordCheckInInput, RecordCheckInResult } from "./cron-monitor-store.ts"
import { checkInTimeout, refreshDeadlines } from "./deadlines.ts"
import { checkInProjection, decodeCheckIn } from "./projections.ts"
import { normalizeUpsertConfig } from "./schedule.ts"
import { cronCheckIns, cronMonitorEnvironments, cronMonitors } from "./schema.ts"
import { applyCheckInTransition, decodeMonitorContextConfig } from "./transitions.ts"

const existingCheckInProjection = {
  id: cronCheckIns.id,
  monitorId: cronCheckIns.monitorId,
  environment: cronCheckIns.environment,
  status: cronCheckIns.status,
  dateAdded: epochOf(cronCheckIns.dateAdded),
}

const lockMonitor = Effect.fnUntraced(function* (db: Queryable, input: RecordCheckInInput) {
  const [monitor] = yield* db
    .select()
    .from(cronMonitors)
    .where(
      and(eq(cronMonitors.projectId, input.projectId), eq(cronMonitors.slug, input.monitorSlug)),
    )
    .for("no key update")
    .pipe(atDatabase)
  return monitor
})

const resolveCheckIn = Effect.fnUntraced(function* (db: Queryable, input: RecordCheckInInput) {
  if (Option.isSome(input.checkInId)) {
    const key = `cron-check-in:${input.projectId}:${input.checkInId.value}`
    yield* db
      .execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`)
      .pipe(atDatabase)
  }
  const monitor = yield* lockMonitor(db, input)
  const environment = Option.getOrElse(input.environment, () => DEFAULT_MONITOR_ENVIRONMENT)
  const existing = yield* Option.match(input.checkInId, {
    onNone: () => Effect.succeedNone,
    onSome: (guid) =>
      db
        .select(existingCheckInProjection)
        .from(cronCheckIns)
        .where(and(eq(cronCheckIns.projectId, input.projectId), eq(cronCheckIns.guid, guid)))
        .pipe(
          atDatabase,
          Effect.map(([row]) => Option.fromUndefinedOr(row)),
        ),
  })
  if (Option.isSome(existing)) {
    if (existing.value.monitorId !== monitor?.id || existing.value.environment !== environment) {
      return { outcome: "ignored", reason: "checkin_environment_mismatch" } as const
    }
    if (existing.value.status !== "in_progress") {
      return { outcome: "ignored", reason: "checkin_finished" } as const
    }
  }
  const configured = yield* configureMonitor(db, input, Option.fromUndefinedOr(monitor))
  if (Option.isNone(configured)) return { outcome: "ignored", reason: "monitor_not_found" } as const
  if (configured.value.status === "disabled")
    return { outcome: "ignored", reason: "monitor_disabled" } as const
  return { outcome: "ready", monitor: configured.value, environment, existing } as const
})

const configureMonitor = Effect.fnUntraced(function* (
  db: Queryable,
  input: RecordCheckInInput,
  current: Option.Option<typeof cronMonitors.$inferSelect>,
) {
  if (Option.isNone(input.monitorConfig)) return current
  let monitor = Option.getOrUndefined(current)
  if (monitor === undefined) {
    const initial = normalizeUpsertConfig(input.monitorConfig.value, Option.none())
    if (Result.isSuccess(initial)) {
      const [created] = yield* db
        .insert(cronMonitors)
        .values({
          projectId: input.projectId,
          slug: input.monitorSlug,
          name: input.monitorSlug,
          isUpserting: true,
          config: initial.success.normalized,
          updatedAt: toDate(input.receivedAt),
        })
        .onConflictDoNothing({ target: [cronMonitors.projectId, cronMonitors.slug] })
        .returning()
        .pipe(atDatabase)
      if (created !== undefined) return Option.some(created)
      monitor = yield* lockMonitor(db, input)
    }
  }
  if (monitor === undefined) return Option.none()
  const updatedAt = toDate(input.receivedAt)
  if (monitor.status === "disabled" || updatedAt <= monitor.updatedAt) return Option.some(monitor)
  const config = normalizeUpsertConfig(input.monitorConfig.value, Option.some(monitor.config))
  if (Result.isFailure(config)) return Option.some(monitor)
  const [updated] = yield* db
    .update(cronMonitors)
    .set({ config: config.success.normalized, isUpserting: true, updatedAt })
    .where(eq(cronMonitors.id, monitor.id))
    .returning()
    .pipe(atDatabase)
  yield* refreshDeadlines(monitor, config.success, updatedAt, false)
  return Option.fromUndefinedOr(updated)
})

const ensureLockedEnvironment = Effect.fnUntraced(function* (
  db: Queryable,
  monitorId: string,
  projectId: string,
  environment: string,
) {
  yield* db
    .insert(cronMonitorEnvironments)
    .values({ monitorId, projectId, environment })
    .onConflictDoNothing()
    .pipe(atDatabase)
  const [locked] = yield* db
    .select({
      id: cronMonitorEnvironments.id,
      status: cronMonitorEnvironments.status,
      isMuted: cronMonitorEnvironments.isMuted,
      lastCheckin: epochOfNullable(cronMonitorEnvironments.lastCheckin),
      nextCheckin: cronMonitorEnvironments.nextCheckin,
    })
    .from(cronMonitorEnvironments)
    .where(
      and(
        eq(cronMonitorEnvironments.monitorId, monitorId),
        eq(cronMonitorEnvironments.environment, environment),
      ),
    )
    .for("update")
    .pipe(atDatabase)
  return locked
})

export const executeRecordCheckIn = Effect.fnUntraced(function* (
  random: SecureRandom.SecureRandom["Service"],
  input: RecordCheckInInput,
): Effect.fn.Return<RecordCheckInResult, MonitorStoreError, TxDb> {
  const db = yield* TxDb
  const resolved = yield* resolveCheckIn(db, input)
  if (resolved.outcome === "ignored") return resolved
  const { monitor, environment } = resolved
  const parsed = yield* decodeMonitorContextConfig(
    monitor.id,
    input.projectId,
    monitor.config,
    monitor.alertActions,
  )
  const env = yield* ensureLockedEnvironment(db, monitor.id, input.projectId, environment)
  if (env === undefined) return yield* new CorruptError({ reason: "无法锁定签到环境" })

  const receivedAt = toDate(input.receivedAt)
  let existing = resolved.existing
  if (input.useLatest && Option.isNone(input.checkInId)) {
    const [latest] = yield* db
      .select(existingCheckInProjection)
      .from(cronCheckIns)
      .where(
        and(
          eq(cronCheckIns.monitorEnvironmentId, env.id),
          eq(cronCheckIns.status, "in_progress"),
          lte(cronCheckIns.dateAdded, receivedAt),
        ),
      )
      .orderBy(desc(cronCheckIns.dateAdded), desc(cronCheckIns.id))
      .limit(1)
      .pipe(atDatabase)
    existing = Option.fromUndefinedOr(latest)
  }

  const timeoutAt =
    input.status === "in_progress"
      ? checkInTimeout(
          Option.isNone(existing) ? receivedAt : cronCheckIns.dateAdded,
          parsed.config.normalized,
        )
      : null
  let savedRow
  if (Option.isSome(existing)) {
    const { id, dateAdded } = existing.value
    const computedDuration =
      input.status === "in_progress"
        ? Option.getOrNull(input.durationMs)
        : Option.getOrElse(input.durationMs, () =>
            Math.max(0, Math.round((input.receivedAt - dateAdded) * 1000)),
          )
    const [updated] = yield* db
      .update(cronCheckIns)
      .set({
        status: input.status,
        durationMs: computedDuration,
        timeoutAt,
        dateUpdated: receivedAt,
        traceId: Option.getOrUndefined(input.traceId),
        release: Option.getOrUndefined(input.release),
      })
      .where(and(eq(cronCheckIns.id, id), eq(cronCheckIns.status, "in_progress")))
      .returning(checkInProjection)
      .pipe(atDatabase)
    savedRow = updated
  } else {
    const guid = Option.isSome(input.checkInId)
      ? input.checkInId.value
      : yield* Effect.map(random.randomBytes(16), Hex.encode)
    const [inserted] = yield* db
      .insert(cronCheckIns)
      .values({
        guid,
        projectId: input.projectId,
        monitorId: monitor.id,
        monitorEnvironmentId: env.id,
        environment,
        status: input.status,
        durationMs: Option.getOrNull(input.durationMs),
        expectedTime: env.nextCheckin,
        timeoutAt,
        traceId: Option.getOrNull(input.traceId),
        release: Option.getOrNull(input.release),
        dateAdded: receivedAt,
        dateUpdated: receivedAt,
      })
      .returning(checkInProjection)
      .pipe(atDatabase)
    savedRow = inserted
  }
  if (savedRow === undefined) return yield* new CorruptError({ reason: "无法写入已锁定的签到" })
  const checkIn = yield* decodeCheckIn(savedRow)
  yield* applyCheckInTransition(
    db,
    {
      ...parsed,
      slug: monitor.slug,
      name: monitor.name,
      monitorMuted: monitor.isMuted,
      envId: env.id,
      environment,
      envStatus: env.status,
      envMuted: env.isMuted,
      lastCheckin: env.lastCheckin,
    },
    {
      checkinId: checkIn.id,
      checkinStatus: checkIn.status,
      checkinAt: checkIn.date_added,
      referenceAt: input.receivedAt,
      expectedTime: Option.getOrNull(checkIn.expected_time),
      durationMs: Option.getOrNull(checkIn.duration_ms),
      firedAt: input.receivedAt,
    },
  )
  return { outcome: "accepted", checkIn }
})
