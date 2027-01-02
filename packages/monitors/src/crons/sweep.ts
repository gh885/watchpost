import { atDatabase, epochOf, epochOfNullable, toDate, type Queryable } from "@watchpost/postgres"
import { and, asc, eq, lte } from "drizzle-orm"
import { Effect } from "effect"
import { type SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import type { CheckInStatus, CronEnvStatus, CronMonitorConfig } from "./model.ts"
import { getPrevSchedule } from "./schedule.ts"
import { cronCheckIns, cronMonitorEnvironments, cronMonitors } from "./schema.ts"
import {
  applyCheckInTransition,
  decodeMonitorContextConfig,
  type LockedMonitorContext,
} from "./transitions.ts"

type ClockCandidateRow = {
  readonly envId: string
  readonly environment: string
  readonly envStatus: CronEnvStatus
  readonly envMuted: boolean
  readonly lastCheckin: number | null
  readonly monitorId: string
  readonly projectId: string
  readonly slug: string
  readonly name: string
  readonly monitorMuted: boolean
  readonly config: CronMonitorConfig
  readonly alertActions: unknown
}

const triggerClockFailure = Effect.fnUntraced(function* (
  db: Queryable,
  row: ClockCandidateRow,
  input: {
    readonly checkinId: string
    readonly checkinStatus: CheckInStatus
    readonly checkinAt: number
    readonly expectedTime: number | null
    readonly durationMs: number | null
    readonly nowSeconds: number
  },
) {
  const parsed = yield* decodeMonitorContextConfig(
    row.monitorId,
    row.projectId,
    row.config,
    row.alertActions,
  )
  const referenceAt = getPrevSchedule(input.checkinAt, input.nowSeconds, parsed.config)
  const ctx: LockedMonitorContext = {
    monitorId: parsed.monitorId,
    projectId: parsed.projectId,
    slug: row.slug,
    name: row.name,
    monitorMuted: row.monitorMuted,
    config: parsed.config,
    alertActions: parsed.alertActions,
    envId: row.envId,
    environment: row.environment,
    envStatus: row.envStatus,
    envMuted: row.envMuted,
    lastCheckin: row.lastCheckin,
  }
  yield* applyCheckInTransition(db, ctx, {
    checkinId: input.checkinId,
    checkinStatus: input.checkinStatus,
    checkinAt: input.checkinAt,
    referenceAt,
    expectedTime: input.expectedTime,
    durationMs: input.durationMs,
    firedAt: input.nowSeconds,
  })
})

export const executeSweepMissed = Effect.fnUntraced(function* (
  db: Queryable,
  random: SecureRandom.SecureRandom["Service"],
  nowSeconds: number,
  limit: number,
) {
  const candidates = yield* db
    .select({
      envId: cronMonitorEnvironments.id,
      environment: cronMonitorEnvironments.environment,
      envStatus: cronMonitorEnvironments.status,
      envMuted: cronMonitorEnvironments.isMuted,
      lastCheckin: epochOfNullable(cronMonitorEnvironments.lastCheckin),
      nextCheckin: epochOfNullable(cronMonitorEnvironments.nextCheckin),
      monitorId: cronMonitors.id,
      projectId: cronMonitors.projectId,
      slug: cronMonitors.slug,
      name: cronMonitors.name,
      monitorMuted: cronMonitors.isMuted,
      config: cronMonitors.config,
      alertActions: cronMonitors.alertActions,
    })
    .from(cronMonitorEnvironments)
    .innerJoin(cronMonitors, eq(cronMonitors.id, cronMonitorEnvironments.monitorId))
    .where(
      and(
        eq(cronMonitors.status, "active"),
        lte(cronMonitorEnvironments.nextCheckinLatest, toDate(nowSeconds)),
      ),
    )
    .orderBy(asc(cronMonitorEnvironments.nextCheckinLatest), asc(cronMonitorEnvironments.id))
    .limit(limit)
    .for("update", { skipLocked: true })
    .pipe(atDatabase)

  let processed = 0
  for (const row of candidates) {
    if (row.nextCheckin === null) continue
    const expectedTime = row.nextCheckin
    const guid = yield* Effect.map(random.randomBytes(16), Hex.encode)

    const [checkin] = yield* db
      .insert(cronCheckIns)
      .values({
        guid,
        projectId: row.projectId,
        monitorId: row.monitorId,
        monitorEnvironmentId: row.envId,
        environment: row.environment,
        status: "missed",
        expectedTime: toDate(expectedTime),
        dateAdded: toDate(expectedTime),
        dateUpdated: toDate(expectedTime),
      })
      .returning({ id: cronCheckIns.id })
      .pipe(atDatabase)
    if (checkin === undefined) continue

    yield* triggerClockFailure(db, row, {
      checkinId: checkin.id,
      checkinStatus: "missed",
      checkinAt: expectedTime,
      expectedTime,
      durationMs: null,
      nowSeconds,
    })
    processed += 1
  }
  return processed
})

export const executeSweepTimeouts = Effect.fnUntraced(function* (
  db: Queryable,
  nowSeconds: number,
  limit: number,
) {
  const candidates = yield* db
    .select({
      checkinId: cronCheckIns.id,
      dateAdded: epochOf(cronCheckIns.dateAdded),
      timeoutAt: epochOf(cronCheckIns.timeoutAt),
      expectedTime: epochOfNullable(cronCheckIns.expectedTime),
      envId: cronMonitorEnvironments.id,
      environment: cronMonitorEnvironments.environment,
      envStatus: cronMonitorEnvironments.status,
      envMuted: cronMonitorEnvironments.isMuted,
      lastCheckin: epochOfNullable(cronMonitorEnvironments.lastCheckin),
      monitorId: cronMonitors.id,
      projectId: cronMonitors.projectId,
      slug: cronMonitors.slug,
      name: cronMonitors.name,
      monitorStatus: cronMonitors.status,
      monitorMuted: cronMonitors.isMuted,
      config: cronMonitors.config,
      alertActions: cronMonitors.alertActions,
    })
    .from(cronCheckIns)
    .innerJoin(
      cronMonitorEnvironments,
      eq(cronMonitorEnvironments.id, cronCheckIns.monitorEnvironmentId),
    )
    .innerJoin(cronMonitors, eq(cronMonitors.id, cronCheckIns.monitorId))
    .where(
      and(eq(cronCheckIns.status, "in_progress"), lte(cronCheckIns.timeoutAt, toDate(nowSeconds))),
    )
    .orderBy(asc(cronCheckIns.timeoutAt), asc(cronCheckIns.dateAdded), asc(cronCheckIns.id))
    .limit(limit)
    .for("update", { skipLocked: true })
    .pipe(atDatabase)

  let processed = 0
  for (const row of candidates) {
    const durationMs = Math.max(0, Math.round((row.timeoutAt - row.dateAdded) * 1000))
    yield* db
      .update(cronCheckIns)
      .set({
        status: "timeout",
        timeoutAt: null,
        durationMs,
        dateUpdated: toDate(nowSeconds),
      })
      .where(eq(cronCheckIns.id, row.checkinId))
      .pipe(atDatabase)
    processed += 1

    if (row.monitorStatus !== "active") continue

    yield* triggerClockFailure(db, row, {
      checkinId: row.checkinId,
      checkinStatus: "timeout",
      checkinAt: row.dateAdded,
      expectedTime: row.expectedTime,
      durationMs,
      nowSeconds,
    })
  }
  return processed
})
