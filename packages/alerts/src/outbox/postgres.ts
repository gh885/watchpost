import {
  Database,
  Db,
  atDatabase,
  atDecode,
  claimLease,
  completeLease,
  decodeFirst,
  decodeRow,
  decodeRows,
  deleteInBatches,
  epochOf,
  epochOfNullable,
  exhaustLease,
  failLease,
  whenSome,
  type Queryable,
} from "@watchpost/postgres"
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { AlertActionSchema } from "../channel/model.ts"
import { alertHits, alertRules } from "../rule/tables.ts"
import { NOTIFICATION_PAYLOAD_VERSION, NotificationPayloadSchema } from "./model.ts"
import { DeliveryRecordSchema, NotificationOutbox, type EnqueueInput } from "./service.ts"
import { notificationOutbox } from "./tables.ts"

const decodeDeliveryFirst = decodeFirst(DeliveryRecordSchema)
const decodeDeliveries = decodeRows(DeliveryRecordSchema)
const decodeClaimed = decodeRow(
  Schema.Struct({
    id: Schema.String,
    attempts: Schema.Int,
    target: AlertActionSchema,
    payload: NotificationPayloadSchema,
  }),
)
const encodePayload = Schema.encodeEffect(NotificationPayloadSchema)
const encodeActions = Schema.encodeEffect(Schema.Array(AlertActionSchema))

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

export const enqueue = Effect.fn("alerts.enqueue")(function* (
  db: Queryable,
  hitId: string,
  input: EnqueueInput,
) {
  if (input.actions.length === 0) return
  const payload = yield* encodePayload({
    version: NOTIFICATION_PAYLOAD_VERSION,
    rule: { id: input.ruleId, name: input.ruleName },
    project_id: input.projectId,
    issue_id: input.issueId,
    event_id: input.eventId,
    ...(Option.isSome(input.environment) ? { environment: input.environment.value } : {}),
    condition: input.condition,
    observed: input.observed,
    fired_at: input.firedAt,
  }).pipe(atDecode)
  const targets = yield* encodeActions(input.actions).pipe(atDecode)
  yield* db
    .insert(notificationOutbox)
    .values(
      targets.map((target, actionIndex) => ({
        ruleId: input.ruleId,
        hitId,
        actionIndex,
        target,
        payload,
      })),
    )
    .onConflictDoNothing({ target: [notificationOutbox.hitId, notificationOutbox.actionIndex] })
    .pipe(atDatabase)
})

export const notificationOutboxLayer = Layer.effect(
  NotificationOutbox,
  Effect.gen(function* () {
    const database = yield* Database
    return NotificationOutbox.of({
      claim: Effect.fn("NotificationOutbox.claim")(function* (leaseSeconds) {
        return yield* database.transaction(
          Effect.gen(function* () {
            const db = yield* Db
            const claimed = yield* claimLease(db, notificationOutbox, leaseSeconds, (id, values) =>
              db
                .update(notificationOutbox)
                .set(values)
                .where(eq(notificationOutbox.id, id))
                .returning()
                .pipe(atDatabase),
            )
            if (Option.isNone(claimed)) return Option.none()
            return Option.some({
              ...(yield* decodeClaimed(claimed.value)),
              token: claimed.value.leaseToken ?? "",
            })
          }),
        )
      }),
      deliveries: Effect.fn("NotificationOutbox.deliveries")(function* (projectId, query) {
        return yield* deliveryBaseQuery(yield* Db)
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
      complete: Effect.fn("NotificationOutbox.complete")(function* (delivery) {
        return yield* completeLease(
          yield* Db,
          notificationOutbox,
          delivery,
          "delivered",
          sql`delivered_at = now()`,
        )
      }),
      fail: Effect.fn("NotificationOutbox.fail")(function* (delivery, options) {
        return yield* failLease(yield* Db, notificationOutbox, delivery, {
          retryAfter: options.retryAfter,
          lastError: options.reason,
        })
      }),
      exhaust: Effect.fn("NotificationOutbox.exhaust")(function* (delivery) {
        return yield* exhaustLease(yield* Db, notificationOutbox, delivery)
      }),
      prune: Effect.fn("NotificationOutbox.prune")(function* (before, batchSize) {
        return yield* deleteInBatches(
          yield* Db,
          notificationOutbox,
          sql`${inArray(notificationOutbox.state, ["delivered", "failed"])} and ${lt(notificationOutbox.createdAt, before)}`,
          batchSize,
        )
      }),
    })
  }),
)
