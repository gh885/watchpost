import { TxDb, atDatabase, toDate } from "@watchpost/postgres"
import { and, eq, sql } from "drizzle-orm"
import { Effect, Schema } from "effect"

import { CronScheduleSchema, type CronMonitorConfig } from "./model.ts"
import {
  checkinMarginSeconds,
  computeNextCheckin,
  type ParsedCronMonitorConfig,
} from "./schedule.ts"
import { cronCheckIns, cronMonitorEnvironments } from "./schema.ts"

const sameSchedule = Schema.toEquivalence(CronScheduleSchema)

export const checkInTimeout = (
  start: Date | typeof cronCheckIns.dateAdded,
  config: CronMonitorConfig,
) => sql`${start}::timestamptz + ${config.max_runtime} * interval '1 minute'`

export const refreshDeadlines = Effect.fnUntraced(function* (
  monitor: { readonly id: string; readonly config: CronMonitorConfig },
  parsed: ParsedCronMonitorConfig,
  changedAt: Date,
  reactivated: boolean,
) {
  const db = yield* TxDb
  const previous = monitor.config
  const config = parsed.normalized
  const target = eq(cronMonitorEnvironments.monitorId, monitor.id)
  if (
    reactivated ||
    previous.timezone !== config.timezone ||
    !sameSchedule(previous.schedule, config.schedule)
  ) {
    const next = computeNextCheckin(changedAt.getTime() / 1000, parsed)
    yield* db
      .update(cronMonitorEnvironments)
      .set({
        nextCheckin: toDate(next.nextCheckin),
        nextCheckinLatest: toDate(next.nextCheckinLatest),
      })
      .where(target)
      .pipe(atDatabase)
  } else if (previous.checkin_margin !== config.checkin_margin) {
    yield* db
      .update(cronMonitorEnvironments)
      .set({
        nextCheckinLatest: sql`${cronMonitorEnvironments.nextCheckin} + ${checkinMarginSeconds(config)} * interval '1 second'`,
      })
      .where(target)
      .pipe(atDatabase)
  }
  if (previous.max_runtime !== config.max_runtime) {
    yield* db
      .update(cronCheckIns)
      .set({ timeoutAt: checkInTimeout(cronCheckIns.dateAdded, config) })
      .where(and(eq(cronCheckIns.monitorId, monitor.id), eq(cronCheckIns.status, "in_progress")))
      .pipe(atDatabase)
  }
})
