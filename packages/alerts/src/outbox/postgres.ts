import {
  Database,
  Db,
  LEASE_RESET_VALUES,
  atDatabase,
  atDecode,
  decodeFirst,
  decodeRow,
  decodeRows,
  deliveryLeaseOps,
  epochOf,
  epochOfNullable,
  whenSome,
  type Queryable,
} from "@watchpost/postgres"
import { and, desc, eq, sql } from "drizzle-orm"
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
      ...deliveryLeaseOps(database, notificationOutbox, {
        spanPrefix: "NotificationOutbox",
        claimRow: (db, id, values) =>
          db
            .update(notificationOutbox)
            .set(values)
            .where(eq(notificationOutbox.id, id))
            .returning()
            .pipe(atDatabase),
        decode: decodeClaimed,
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
    })
  }),
)
