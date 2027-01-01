import type { UnavailableError } from "@watchpost/failure"
import {
  Db,
  LEASE_RESET_VALUES,
  atDatabase,
  decodeFirst,
  decodeRow,
  decodeRows,
  deliveryLeaseOps,
  epochOf,
  epochOfNullable,
  whenSome,
  type Queryable,
  leaseQueueStateCounts,
  replayFailedLease,
  type LeaseStateCount,
} from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/wire"
import { and, desc, eq, sql } from "drizzle-orm"
import { createSelectSchema } from "drizzle-orm/effect-schema"
import type { SelectResultFields } from "drizzle-orm/query-builders/select.types"
import { Context, Effect, Option, Layer, Struct } from "effect"

import { type AlertAction, type DeliveryState, AlertActionSchema } from "../channel/model.ts"
import type { AlertError, AlertStoreError, HitInput } from "../rule/alert-store.ts"
import { alertHits, alertRules } from "../rule/schema.ts"
import {
  DeliveryRecordSchema,
  type DeliveryRecord,
  type NotificationPayload,
  NotificationPayloadSchema,
} from "./model.ts"
import { notificationOutbox } from "./schema.ts"

export type EnqueueInput = HitInput

export type DeliveryQuery = {
  readonly state: Option.Option<DeliveryState>
  readonly limit: number
}

export type OutboxDelivery<Payload> = {
  readonly id: string
  readonly token: string
  readonly attempts: number
  readonly target: AlertAction
  readonly payload: Payload
}

export type OutboxFailOptions = {
  readonly reason: string
  readonly retryAfter: Option.Option<number>
}

export type OutboxConsumerService<Payload, E> = {
  readonly claim: (
    leaseSeconds: number,
    limit?: number,
  ) => Effect.Effect<readonly OutboxDelivery<Payload>[], E, Db>
  readonly complete: (delivery: OutboxDelivery<Payload>) => Effect.Effect<boolean, E, Db>
  readonly fail: (
    delivery: OutboxDelivery<Payload>,
    options: OutboxFailOptions,
  ) => Effect.Effect<boolean, E, Db>
  readonly exhaust: (delivery: OutboxDelivery<Payload>) => Effect.Effect<boolean, E, Db>
  readonly prune: (before: Date, batchSize: number) => Effect.Effect<number, E, Db>
}

export type Delivery = OutboxDelivery<NotificationPayload>
export type FailOptions = OutboxFailOptions

const decodeDeliveryFirst = decodeFirst(DeliveryRecordSchema)
const decodeDeliveries = decodeRows(DeliveryRecordSchema)
const decodeClaimed = decodeRow(
  createSelectSchema(notificationOutbox, {
    target: AlertActionSchema,
    payload: NotificationPayloadSchema,
  }).mapFields(Struct.pick(["id", "attempts", "target", "payload"])),
)

const deliveryBaseQuery = (db: Queryable) =>
  db
    .select({
      id: notificationOutbox.id,
      ruleId: notificationOutbox.ruleId,
      ruleName: alertRules.name,
      hitId: notificationOutbox.hitId,
      projectId: alertHits.projectId,
      issueId: alertHits.issueId,
      target: notificationOutbox.target,
      state: notificationOutbox.state,
      attempts: notificationOutbox.attempts,
      lastError: notificationOutbox.lastError,
      availableAt: epochOf(notificationOutbox.availableAt),
      createdAt: epochOf(notificationOutbox.createdAt),
      deliveredAt: epochOfNullable(notificationOutbox.deliveredAt),
    })
    .from(notificationOutbox)
    .innerJoin(alertHits, eq(alertHits.id, notificationOutbox.hitId))
    .innerJoin(alertRules, eq(alertRules.id, notificationOutbox.ruleId))

export type OutboxStateCount = LeaseStateCount

const failedNotificationProjection = {
  id: notificationOutbox.id,
  ruleId: notificationOutbox.ruleId,
  hitId: notificationOutbox.hitId,
  attempts: notificationOutbox.attempts,
  lastError: notificationOutbox.lastError,
  availableAt: epochOf(notificationOutbox.availableAt),
}

export type FailedNotificationRow = Readonly<
  SelectResultFields<typeof failedNotificationProjection>
>

export const notificationQueueStats = Effect.fn("NotificationOutbox.stats")(
  function* (): Effect.fn.Return<readonly OutboxStateCount[], UnavailableError, Db> {
    const db = yield* Db
    return yield* leaseQueueStateCounts(db, notificationOutbox)
  },
)

export const listFailedNotifications = Effect.fn("NotificationOutbox.listFailed")(function* (
  limit: number,
): Effect.fn.Return<readonly FailedNotificationRow[], UnavailableError, Db> {
  const db = yield* Db
  return yield* db
    .select(failedNotificationProjection)
    .from(notificationOutbox)
    .where(eq(notificationOutbox.state, "failed"))
    .orderBy(desc(notificationOutbox.availableAt), desc(notificationOutbox.id))
    .limit(limit)
    .pipe(atDatabase)
})

export const replayFailedNotifications = Effect.fn("NotificationOutbox.replayFailed")(function* (
  id: Option.Option<string>,
): Effect.fn.Return<number, UnavailableError, Db> {
  const db = yield* Db
  return yield* replayFailedLease(
    db,
    notificationOutbox,
    id,
    sql`exists (select 1 from ${alertRules} where ${alertRules.id} = ${notificationOutbox.ruleId})`,
  )
})

/** @effect-expect-leaking Db */
export class NotificationOutbox extends Context.Service<
  NotificationOutbox,
  OutboxConsumerService<NotificationPayload, AlertError> & {
    readonly deliveries: (
      projectId: ProjectId,
      query: DeliveryQuery,
    ) => Effect.Effect<readonly DeliveryRecord[], AlertStoreError, Db>
    readonly retry: (
      projectId: ProjectId,
      deliveryId: string,
    ) => Effect.Effect<Option.Option<DeliveryRecord>, AlertStoreError, Db>
  }
>()("watchpost/alerts/NotificationOutbox") {
  static readonly layer = Layer.succeed(
    NotificationOutbox,
    NotificationOutbox.of({
      ...deliveryLeaseOps(notificationOutbox, {
        spanPrefix: "NotificationOutbox",
        decode: decodeClaimed,
      }),
      deliveries: Effect.fn("NotificationOutbox.deliveries")(function* (projectId, query) {
        const db = yield* Db
        return yield* deliveryBaseQuery(db)
          .where(
            and(
              eq(alertHits.projectId, projectId),
              whenSome(query.state, (state) => eq(notificationOutbox.state, state)),
            ),
          )
          .orderBy(desc(notificationOutbox.createdAt), desc(notificationOutbox.id))
          .limit(query.limit)
          .pipe(atDatabase, Effect.flatMap(decodeDeliveries))
      }),
      retry: Effect.fn("NotificationOutbox.retry")(function* (projectId, deliveryId) {
        const db = yield* Db
        const updated = yield* db
          .update(notificationOutbox)
          .set(LEASE_RESET_VALUES)
          .where(
            and(
              eq(notificationOutbox.id, deliveryId),
              eq(notificationOutbox.state, "failed"),
              sql`exists (select 1 from ${alertHits} where ${alertHits.id} = ${notificationOutbox.hitId} and ${alertHits.projectId} = ${projectId})`,
              sql`exists (select 1 from ${alertRules} where ${alertRules.id} = ${notificationOutbox.ruleId})`,
            ),
          )
          .pipe(atDatabase)
        if ((updated.rowCount ?? 0) === 0) return Option.none()
        return yield* deliveryBaseQuery(db)
          .where(eq(notificationOutbox.id, deliveryId))
          .limit(1)
          .pipe(atDatabase, Effect.flatMap(decodeDeliveryFirst))
      }),
    }),
  )
}
