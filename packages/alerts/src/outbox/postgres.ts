import { UnavailableError } from "@watchpost/failure"
import {
  Database,
  Db,
  atDatabase,
  atDecode,
  claimLeaseCandidate,
  completeLease,
  epochOf,
  epochOfNullable,
  exhaustLease,
  failLease,
  leaseClaimSet,
  whenSome,
  type Queryable,
} from "@watchpost/postgres"
import { and, desc, eq, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"

import { AlertActionSchema } from "../rule/model.ts"
import { alertHits, alertRules } from "../rule/tables.ts"
import { NOTIFICATION_PAYLOAD_VERSION, NotificationPayloadSchema } from "./model.ts"
import { DeliveryRecordSchema, NotificationOutbox, type EnqueueInput } from "./service.ts"
import { notificationOutbox } from "./tables.ts"

const ClaimedSchema = Schema.Struct({
  id: Schema.String,
  attempts: Schema.Int,
  target: AlertActionSchema,
  payload: NotificationPayloadSchema,
})

const decodeDelivery = Schema.decodeUnknownEffect(DeliveryRecordSchema)
const decodeDeliveries = Schema.decodeUnknownEffect(Schema.Array(DeliveryRecordSchema))
const decodeClaimed = Schema.decodeUnknownEffect(ClaimedSchema)
const encodePayload = Schema.encodeEffect(NotificationPayloadSchema)
const encodeActions = Schema.encodeEffect(Schema.Array(AlertActionSchema))

const deliveryColumns = {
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
}

const deliveryBaseQuery = (db: Queryable) =>
  db
    .select(deliveryColumns)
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
    const connection = yield* Db
    const database = yield* Database
    return NotificationOutbox.of({
      claim: Effect.fn("NotificationOutbox.claim")(function* (leaseSeconds) {
        return yield* database.transaction(
          Effect.gen(function* () {
            const db = yield* Db
            const candidate = yield* claimLeaseCandidate(db, notificationOutbox)
            if (Option.isNone(candidate)) return Option.none()
            const [claimed] = yield* db
              .update(notificationOutbox)
              .set(leaseClaimSet(notificationOutbox, leaseSeconds))
              .where(eq(notificationOutbox.id, candidate.value))
              .returning()
              .pipe(atDatabase)
            if (claimed === undefined)
              return yield* new UnavailableError({ reason: "领取没有返回租约" })
            const decoded = yield* decodeClaimed(claimed).pipe(atDecode)
            return Option.some({ ...decoded, token: claimed.leaseToken ?? "" })
          }),
        )
      }),
      deliveries: Effect.fn("NotificationOutbox.deliveries")(function* (projectId, query) {
        const rows = yield* deliveryBaseQuery(yield* Db)
          .where(
            and(
              eq(alertHits.projectId, projectId),
              whenSome(query.state, (state) => eq(notificationOutbox.state, state)),
            ),
          )
          .orderBy(desc(notificationOutbox.createdAt), desc(notificationOutbox.id))
          .limit(query.limit)
          .pipe(atDatabase)
        return yield* decodeDeliveries(rows).pipe(atDecode)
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
            ),
          )
          .pipe(atDatabase)
        if ((updated.rowCount ?? 0) === 0) return Option.none()
        const [row] = yield* deliveryBaseQuery(db)
          .where(eq(notificationOutbox.id, deliveryId))
          .limit(1)
          .pipe(atDatabase)
        return row === undefined
          ? Option.none()
          : Option.some(yield* decodeDelivery(row).pipe(atDecode))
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
        return yield* failLease(connection, notificationOutbox, delivery, {
          retryAfter: options.retryAfter,
          lastError: options.reason,
        })
      }),
      exhaust: Effect.fn("NotificationOutbox.exhaust")(function* (delivery) {
        return yield* exhaustLease(connection, notificationOutbox, delivery)
      }),
    })
  }),
)
