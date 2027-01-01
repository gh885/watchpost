import { atDatabase, epochOf, epochOfNullable, toDate, type Queryable } from "@watchpost/postgres"
import { and, desc, eq } from "drizzle-orm"
import { Effect, Option, Result } from "effect"
import { type SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import { DEFAULT_MONITOR_ENVIRONMENT, type MonitorStoreError } from "../model.ts"
import type { RecordCheckInInput, RecordCheckInResult } from "./cron-monitor-store.ts"
import type { CronMonitorConfig } from "./model.ts"
import { checkInProjection, decodeCheckIn } from "./projections.ts"
import { normalizeUpsertConfig } from "./schedule.ts"
import { cronCheckIns, cronMonitorEnvironments, cronMonitors } from "./schema.ts"
import {
  advanceEnvironmentSchedule,
  applyFailedTransition,
  applyOkTransition,
  decodeMonitorContextConfig,
  type LockedMonitorContext,
} from "./transitions.ts"

const TERMINAL_STATUSES = new Set(["ok", "error", "missed", "timeout"])

const findMonitorBySlug = Effect.fnUntraced(function* (
  db: Queryable,
  projectId: string,
  slug: string,
) {
  const [found] = yield* db
    .select()
    .from(cronMonitors)
    .where(and(eq(cronMonitors.projectId, projectId), eq(cronMonitors.slug, slug)))
    .limit(1)
    .pipe(atDatabase)
  return found
})

const ensureMonitorForCheckIn = Effect.fnUntraced(function* (
  db: Queryable,
  input: RecordCheckInInput,
) {
  const existing = yield* findMonitorBySlug(db, input.projectId, input.monitorSlug)

  if (Option.isNone(input.monitorConfig)) {
    return existing
  }

  const existingConfig =
    existing !== undefined ? Option.some(existing.config) : Option.none<CronMonitorConfig>()
  const normalized = normalizeUpsertConfig(input.monitorConfig.value, existingConfig)
  if (Result.isFailure(normalized)) {
    return existing
  }

  if (existing === undefined) {
    const [created] = yield* db
      .insert(cronMonitors)
      .values({
        projectId: input.projectId,
        slug: input.monitorSlug,
        name: input.monitorSlug,
        status: "active",
        isUpserting: true,
        isMuted: false,
        config: normalized.success.normalized,
        alertActions: [],
        updatedAt: toDate(input.receivedAt),
      })
      .onConflictDoNothing()
      .returning()
      .pipe(atDatabase)
    if (created !== undefined) return created
    return yield* findMonitorBySlug(db, input.projectId, input.monitorSlug)
  }

  const [updated] = yield* db
    .update(cronMonitors)
    .set({
      config: normalized.success.normalized,
      isUpserting: true,
      updatedAt: toDate(input.receivedAt),
    })
    .where(eq(cronMonitors.id, existing.id))
    .returning()
    .pipe(atDatabase)
  return updated ?? existing
})

const ensureLockedEnvironment = Effect.fnUntraced(function* (
  db: Queryable,
  monitorId: string,
  projectId: string,
  environment: string,
  monitorMuted: boolean,
) {
  yield* db
    .insert(cronMonitorEnvironments)
    .values({
      monitorId,
      projectId,
      environment,
      status: "active",
      isMuted: monitorMuted,
    })
    .onConflictDoNothing()
    .pipe(atDatabase)

  const [locked] = yield* db
    .select({
      id: cronMonitorEnvironments.id,
      environment: cronMonitorEnvironments.environment,
      status: cronMonitorEnvironments.status,
      isMuted: cronMonitorEnvironments.isMuted,
      lastCheckin: epochOfNullable(cronMonitorEnvironments.lastCheckin),
      nextCheckin: epochOfNullable(cronMonitorEnvironments.nextCheckin),
    })
    .from(cronMonitorEnvironments)
    .where(
      and(
        eq(cronMonitorEnvironments.monitorId, monitorId),
        eq(cronMonitorEnvironments.environment, environment),
      ),
    )
    .for("update")
    .limit(1)
    .pipe(atDatabase)
  return locked
})

const findExistingCheckIn = Effect.fnUntraced(function* (
  db: Queryable,
  input: RecordCheckInInput,
  envId: string,
) {
  if (input.useLatest) {
    const [latest] = yield* db
      .select({
        id: cronCheckIns.id,
        status: cronCheckIns.status,
        dateAdded: epochOf(cronCheckIns.dateAdded),
        expectedTime: epochOfNullable(cronCheckIns.expectedTime),
      })
      .from(cronCheckIns)
      .where(
        and(eq(cronCheckIns.monitorEnvironmentId, envId), eq(cronCheckIns.status, "in_progress")),
      )
      .orderBy(desc(cronCheckIns.dateAdded))
      .limit(1)
      .pipe(atDatabase)
    return latest
  }
  if (Option.isNone(input.checkInId)) return undefined
  const [byGuid] = yield* db
    .select({
      id: cronCheckIns.id,
      status: cronCheckIns.status,
      dateAdded: epochOf(cronCheckIns.dateAdded),
      expectedTime: epochOfNullable(cronCheckIns.expectedTime),
    })
    .from(cronCheckIns)
    .where(
      and(
        eq(cronCheckIns.projectId, input.projectId),
        eq(cronCheckIns.guid, input.checkInId.value),
      ),
    )
    .limit(1)
    .pipe(atDatabase)
  return byGuid
})

export const executeRecordCheckIn = Effect.fnUntraced(function* (
  db: Queryable,
  random: SecureRandom.SecureRandom["Service"],
  input: RecordCheckInInput,
): Effect.fn.Return<RecordCheckInResult, MonitorStoreError> {
  const monitor = yield* ensureMonitorForCheckIn(db, input)
  if (monitor === undefined) {
    return { outcome: "ignored", reason: "monitor_not_found" } as const
  }
  if (monitor.status === "disabled") {
    return { outcome: "ignored", reason: "monitor_disabled" } as const
  }

  const parsed = yield* decodeMonitorContextConfig(
    monitor.id,
    input.projectId,
    monitor.config,
    monitor.alertActions,
  )
  const environment = Option.getOrElse(input.environment, () => DEFAULT_MONITOR_ENVIRONMENT)
  const env = yield* ensureLockedEnvironment(
    db,
    monitor.id,
    input.projectId,
    environment,
    monitor.isMuted,
  )
  if (env === undefined) {
    return { outcome: "ignored", reason: "environment_unavailable" } as const
  }

  const timeoutAt =
    input.status === "in_progress"
      ? toDate(input.receivedAt + parsed.config.normalized.max_runtime * 60)
      : null

  const existing = yield* findExistingCheckIn(db, input, env.id)
  if (existing !== undefined && TERMINAL_STATUSES.has(existing.status)) {
    return { outcome: "ignored", reason: "checkin_finished" } as const
  }

  let savedRow
  if (existing !== undefined) {
    const computedDuration =
      input.status === "in_progress"
        ? Option.getOrNull(input.durationMs)
        : Option.getOrElse(input.durationMs, () =>
            Math.max(0, Math.round((input.receivedAt - existing.dateAdded) * 1000)),
          )
    const [updated] = yield* db
      .update(cronCheckIns)
      .set({
        status: input.status,
        durationMs: computedDuration,
        timeoutAt,
        dateUpdated: toDate(input.receivedAt),
        ...(Option.isSome(input.traceId) ? { traceId: input.traceId.value } : {}),
        ...(Option.isSome(input.release) ? { release: input.release.value } : {}),
      })
      .where(eq(cronCheckIns.id, existing.id))
      .returning(checkInProjection)
      .pipe(atDatabase)
    savedRow = updated
  } else {
    const guid = Option.isSome(input.checkInId)
      ? input.checkInId.value
      : Hex.encode(yield* random.randomBytes(16))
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
        expectedTime: env.nextCheckin !== null ? toDate(env.nextCheckin) : null,
        timeoutAt,
        traceId: Option.getOrNull(input.traceId),
        release: Option.getOrNull(input.release),
        dateAdded: toDate(input.receivedAt),
        dateUpdated: toDate(input.receivedAt),
      })
      .returning(checkInProjection)
      .pipe(atDatabase)
    savedRow = inserted
  }

  if (savedRow === undefined) {
    return { outcome: "ignored", reason: "checkin_unavailable" } as const
  }

  const checkIn = yield* decodeCheckIn(savedRow)
  const ctx: LockedMonitorContext = {
    monitorId: parsed.monitorId,
    projectId: parsed.projectId,
    slug: monitor.slug,
    name: monitor.name,
    monitorMuted: monitor.isMuted,
    config: parsed.config,
    alertActions: parsed.alertActions,
    envId: env.id,
    environment: env.environment,
    envStatus: env.status,
    envMuted: env.isMuted,
    lastCheckin: env.lastCheckin,
  }

  if (input.status === "in_progress") {
    yield* advanceEnvironmentSchedule(db, env.id, parsed.config, {
      lastCheckin: env.lastCheckin,
      checkinAt: checkIn.date_added,
      referenceAt: input.receivedAt,
    })
  } else if (input.status === "ok") {
    yield* applyOkTransition(db, ctx, {
      checkinId: checkIn.id,
      checkinAt: checkIn.date_added,
      referenceAt: input.receivedAt,
      expectedTime: Option.getOrNull(checkIn.expected_time),
      durationMs: Option.getOrNull(checkIn.duration_ms),
      firedAt: input.receivedAt,
    })
  } else {
    yield* applyFailedTransition(db, ctx, {
      checkinId: checkIn.id,
      checkinStatus: "error",
      checkinAt: checkIn.date_added,
      referenceAt: input.receivedAt,
      expectedTime: Option.getOrNull(checkIn.expected_time),
      durationMs: Option.getOrNull(checkIn.duration_ms),
      firedAt: input.receivedAt,
    })
  }

  return { outcome: "accepted", checkIn } as const
})
