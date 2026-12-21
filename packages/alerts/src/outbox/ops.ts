import type { UnavailableError } from "@watchpost/failure"
import { Db, atDatabase, epochOf, whenSome } from "@watchpost/postgres"
import { and, count, desc, eq, sql } from "drizzle-orm"
import { Effect, type Option } from "effect"

import { alertRules } from "../rule/tables.ts"
import { notificationOutbox } from "./tables.ts"

export type OutboxStateCount = {
  readonly state: string
  readonly count: number
}

export type FailedNotificationRow = {
  readonly id: string
  readonly ruleId: string
  readonly hitId: string
  readonly attempts: number
  readonly lastError: string | null
  readonly availableAt: number
}

export const notificationQueueStats = Effect.fn("NotificationOutbox.stats")(
  function* (): Effect.fn.Return<readonly OutboxStateCount[], UnavailableError, Db> {
    return yield* (yield* Db)
      .select({ state: notificationOutbox.state, count: count() })
      .from(notificationOutbox)
      .groupBy(notificationOutbox.state)
      .pipe(atDatabase)
  },
)

export const listFailedNotifications = Effect.fn("NotificationOutbox.listFailed")(function* (
  limit: number,
): Effect.fn.Return<readonly FailedNotificationRow[], UnavailableError, Db> {
  return yield* (yield* Db)
    .select({
      id: notificationOutbox.id,
      ruleId: notificationOutbox.ruleId,
      hitId: notificationOutbox.hitId,
      attempts: notificationOutbox.attempts,
      lastError: notificationOutbox.lastError,
      availableAt: epochOf(notificationOutbox.availableAt),
    })
    .from(notificationOutbox)
    .where(eq(notificationOutbox.state, "failed"))
    .orderBy(desc(notificationOutbox.availableAt), desc(notificationOutbox.id))
    .limit(limit)
    .pipe(atDatabase)
})

export const replayFailedNotifications = Effect.fn("NotificationOutbox.replayFailed")(function* (
  id: Option.Option<string>,
): Effect.fn.Return<number, UnavailableError, Db> {
  const result = yield* (yield* Db)
    .update(notificationOutbox)
    .set({
      state: "pending",
      attempts: 0,
      availableAt: sql`now()`,
      lastError: null,
      leaseToken: null,
      leaseUntil: null,
    })
    .where(
      and(
        eq(notificationOutbox.state, "failed"),
        whenSome(id, (target) => eq(notificationOutbox.id, target)),
        sql`exists (select 1 from ${alertRules} where ${alertRules.id} = ${notificationOutbox.ruleId})`,
      ),
    )
    .pipe(atDatabase)
  return result.rowCount ?? 0
})
