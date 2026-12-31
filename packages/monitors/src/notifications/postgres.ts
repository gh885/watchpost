import { AlertActionSchema, encodeAlertActions, type AlertAction } from "@watchpost/alerts"
import {
  Db,
  atDatabase,
  atDecode,
  decodeRow,
  decodeRows,
  deliveryLeaseOps,
  epochOf,
  epochOfNullable,
  leaseQueueStateCounts,
  type Queryable,
} from "@watchpost/postgres"
import { and, desc, eq } from "drizzle-orm"
import { createSelectSchema } from "drizzle-orm/effect-schema"
import { Effect, Layer, Schema, Struct } from "effect"

import {
  MonitorDeliveryRecordSchema,
  MonitorNotificationPayloadSchema,
  type MonitorNotificationPayload,
} from "./model.ts"
import { MonitorNotificationOutbox } from "./service.ts"
import { monitorNotifications } from "./tables.ts"

const decodeDeliveries = decodeRows(MonitorDeliveryRecordSchema)
const decodeClaimed = decodeRow(
  createSelectSchema(monitorNotifications, {
    target: AlertActionSchema,
    payload: MonitorNotificationPayloadSchema,
  }).mapFields(Struct.pick(["id", "attempts", "target", "payload"])),
)
const encodePayload = Schema.encodeEffect(MonitorNotificationPayloadSchema)

export const enqueueMonitorNotifications = Effect.fn("monitors.enqueueNotifications")(function* (
  db: Queryable,
  actions: readonly AlertAction[],
  payload: MonitorNotificationPayload,
) {
  if (actions.length === 0) return
  const encodedPayload = yield* encodePayload(payload).pipe(atDecode)
  const encodedTargets = yield* encodeAlertActions(actions).pipe(atDecode)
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

export const monitorNotificationQueueStats = Effect.fn("MonitorNotificationOutbox.stats")(
  function* () {
    return yield* leaseQueueStateCounts(yield* Db, monitorNotifications)
  },
)

export const monitorNotificationOutboxLayer = Layer.succeed(
  MonitorNotificationOutbox,
  MonitorNotificationOutbox.of({
    ...deliveryLeaseOps(monitorNotifications, {
      spanPrefix: "MonitorNotificationOutbox",
      decode: decodeClaimed,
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
  }),
)
