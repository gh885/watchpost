import { AlertActionSchema, type AlertAction } from "@watchpost/alerts"
import {
  Database,
  Db,
  atDatabase,
  atDecode,
  claimLeaseDecoded,
  completeLease,
  decodeRow,
  decodeRows,
  deleteInBatches,
  epochOf,
  epochOfNullable,
  exhaustLease,
  failLease,
  type Queryable,
} from "@watchpost/postgres"
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm"
import { Effect, Layer, Schema } from "effect"

import {
  MonitorDeliveryRecordSchema,
  MonitorNotificationPayloadSchema,
  type MonitorNotificationPayload,
} from "./model.ts"
import { MonitorNotificationOutbox } from "./service.ts"
import { monitorNotifications } from "./tables.ts"

const decodeDeliveries = decodeRows(MonitorDeliveryRecordSchema)
const decodeClaimed = decodeRow(
  Schema.Struct({
    id: Schema.String,
    attempts: Schema.Int,
    target: AlertActionSchema,
    payload: MonitorNotificationPayloadSchema,
  }),
)
const encodePayload = Schema.encodeEffect(MonitorNotificationPayloadSchema)
const encodeActions = Schema.encodeEffect(Schema.Array(AlertActionSchema))

export const enqueueMonitorNotifications = Effect.fn("monitors.enqueueNotifications")(function* (
  db: Queryable,
  actions: readonly AlertAction[],
  payload: MonitorNotificationPayload,
) {
  if (actions.length === 0) return
  const encodedPayload = yield* encodePayload(payload).pipe(atDecode)
  const encodedTargets = yield* encodeActions(actions).pipe(atDecode)
  yield* db
    .insert(monitorNotifications)
    .values(
      encodedTargets.map((target, actionIndex) => ({
        projectId: payload.project_id,
        monitorKind: payload.kind,
        monitorId: payload.monitor.id,
        incidentId: payload.incident_id,
        event: payload.event,
        actionIndex,
        target,
        payload: encodedPayload,
      })),
    )
    .onConflictDoNothing({
      target: [
        monitorNotifications.incidentId,
        monitorNotifications.event,
        monitorNotifications.actionIndex,
      ],
    })
    .pipe(atDatabase)
})

export const monitorNotificationOutboxLayer = Layer.effect(
  MonitorNotificationOutbox,
  Effect.gen(function* () {
    const database = yield* Database
    return MonitorNotificationOutbox.of({
      claim: Effect.fn("MonitorNotificationOutbox.claim")(function* (leaseSeconds) {
        return yield* claimLeaseDecoded(
          database,
          monitorNotifications,
          leaseSeconds,
          (db, id, values) =>
            db
              .update(monitorNotifications)
              .set(values)
              .where(eq(monitorNotifications.id, id))
              .returning()
              .pipe(atDatabase),
          decodeClaimed,
        )
      }),

      listByMonitor: Effect.fn("MonitorNotificationOutbox.listByMonitor")(
        function* (projectId, monitorId, limit) {
          const rows = yield* (yield* Db)
            .select({
              id: monitorNotifications.id,
              projectId: monitorNotifications.projectId,
              monitorKind: monitorNotifications.monitorKind,
              monitorId: monitorNotifications.monitorId,
              incidentId: monitorNotifications.incidentId,
              event: monitorNotifications.event,
              target: monitorNotifications.target,
              state: monitorNotifications.state,
              attempts: monitorNotifications.attempts,
              lastError: monitorNotifications.lastError,
              availableAt: epochOf(monitorNotifications.availableAt),
              createdAt: epochOf(monitorNotifications.createdAt),
              deliveredAt: epochOfNullable(monitorNotifications.deliveredAt),
            })
            .from(monitorNotifications)
            .where(
              and(
                eq(monitorNotifications.projectId, projectId),
                eq(monitorNotifications.monitorId, monitorId),
              ),
            )
            .orderBy(desc(monitorNotifications.createdAt), desc(monitorNotifications.id))
            .limit(limit)
            .pipe(atDatabase)
          return yield* decodeDeliveries(rows)
        },
      ),

      complete: Effect.fn("MonitorNotificationOutbox.complete")(function* (delivery) {
        return yield* completeLease(
          yield* Db,
          monitorNotifications,
          delivery,
          "delivered",
          sql`delivered_at = now()`,
        )
      }),

      fail: Effect.fn("MonitorNotificationOutbox.fail")(function* (delivery, options) {
        return yield* failLease(yield* Db, monitorNotifications, delivery, {
          retryAfter: options.retryAfter,
          lastError: options.reason,
        })
      }),

      exhaust: Effect.fn("MonitorNotificationOutbox.exhaust")(function* (delivery) {
        return yield* exhaustLease(yield* Db, monitorNotifications, delivery)
      }),

      prune: Effect.fn("MonitorNotificationOutbox.prune")(function* (before, batchSize) {
        return yield* deleteInBatches(
          yield* Db,
          monitorNotifications,
          sql`${inArray(monitorNotifications.state, ["delivered", "failed"])} and ${lt(monitorNotifications.createdAt, before)}`,
          batchSize,
        )
      }),
    })
  }),
)
